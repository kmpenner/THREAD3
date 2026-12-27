"""
cli/kraken_read.py - run by `thread3.mjs kraken` with the Python of the user's own Kraken (7 or later).
Nothing here is part of Kraken; it only calls its public task API.

  kraken_read.py segment IMAGE OUT.json --direction rtl|ltr [--model FILE] [--threads N]
      -> { version, size: [w, h], lines: [{ b: baseline, p: outline, t: type }] }, in pixels of the upright image.
         Without --model, Kraken's own line finder
  kraken_read.py read IMAGE OUT.json --lines LINES.json --model FILE --direction rtl|ltr [--threads N]
      LINES.json: [{ id, b, p }]
      -> { version, lines: [{ id, chars: [[char, confidence, x0, x1], ...] }] }, characters in reading order
"""
import argparse
import json
import os
import sys
import tempfile
import warnings

warnings.filterwarnings('ignore')



def true_names(task):
    """A file can carry two tables of line types that disagree: the same names against different numbers. The full
    table is the one the finder was trained with (seen in CLLG's, where the text was called apparatus)."""
    for m in getattr(task, 'seg_models', []):
        d = m.user_metadata
        used, full = (d.get('class_mapping') or {}).get('baselines') or {}, (d.get('_full_class_mapping') or {}).get('baselines') or {}
        if used != full and set(used) == set(full) and sorted(used.values()) == sorted(full.values()):
            d['class_mapping'] = {**d['class_mapping'], 'baselines': dict(full)}
    return task


def line_finder(path):
    """The model in the file; one part of it may need an add-on to Kraken that is not here (D-FINE, for page
    regions). Then the file is opened without that part, if a part that finds lines is left."""
    from kraken.tasks import SegmentationTaskModel
    try:
        return SegmentationTaskModel.load_model(path)
    except ValueError as e:
        if not path or not path.endswith('.safetensors') or 'not in model registry' not in str(e):
            raise
    from kraken.models.utils import create_model
    from safetensors import safe_open
    from safetensors.torch import save_file
    with safe_open(path, framework='pt') as f:
        meta = f.metadata()
        parts, known = json.loads(meta['kraken_meta']), {}
        for k, m in parts.items():
            args = {x: y for x, y in m.items() if x not in ('_tasks', '_kraken_min_version', '_model')}
            try:
                create_model(m['_model'], **{**args, 'model_type': m.get('_tasks') or []})
                known[k] = m
            except Exception as e:
                if 'not in model registry' not in str(e):
                    raise
        if not any((m.get('class_mapping') or {}).get('baselines') and 'segmentation' in m['_tasks'] for m in known.values()):
            sys.exit(f'{os.path.basename(path)} needs an add-on to Kraken: ' + ', '.join(m['_model'] for k, m in parts.items() if k not in known))
        with tempfile.TemporaryDirectory() as d:
            small = os.path.join(d, 'lines.safetensors')
            mine = lambda k: k.split('.')[0] in known
            save_file({k: f.get_tensor(k) for k in f.keys() if mine(k)}, small,
                      {**{k: v for k, v in meta.items() if k == 'kraken_meta' or mine(k)}, 'kraken_meta': json.dumps(known)})
            return SegmentationTaskModel.load_model(small)


def kind(line):
    t = (line.tags or {}).get('type')
    t = t[0] if isinstance(t, list) and t else t
    return str(t.get('type', '')) if isinstance(t, dict) else str(t or '')


def outlines(lines, pts):
    """Baseline and outline of every line. Kraken cannot always draw an outline; such a line gets a band along its
    baseline, as high as the page's other lines, so that it is read and not lost."""
    have = [(l, pts(l.baseline), pts(l.boundary)) for l in lines if l.baseline and l.boundary]
    mid = lambda a: sorted(a)[len(a) // 2] if a else 0
    up = mid([min(y for _, y in b) - min(y for _, y in p) for _, b, p in have]) or 30
    down = mid([max(y for _, y in p) - max(y for _, y in b) for _, b, p in have]) or 10
    for l in lines:
        if not l.baseline:
            continue
        b = pts(l.baseline)
        p = pts(l.boundary) if l.boundary else [[x, max(0, y - up)] for x, y in b] + [[x, y + down] for x, y in reversed(b)]
        yield {'b': b, 'p': p, 't': kind(l)}


def main():
    a = argparse.ArgumentParser()
    a.add_argument('what', choices=['segment', 'read'])
    a.add_argument('image')
    a.add_argument('out')
    a.add_argument('--lines')
    a.add_argument('--model')
    a.add_argument('--direction', default='ltr', choices=['ltr', 'rtl'])
    a.add_argument('--threads', type=int, default=2)
    o = a.parse_args()
    from importlib.metadata import version
    v = version('kraken')
    if int(v.split('.')[0]) < 7:
        sys.exit(f'Kraken {v} is too old for this command; it needs version 7 or later')
    import torch
    torch.set_num_threads(o.threads)
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(o.image)).convert('RGB')
    direction = 'horizontal-rl' if o.direction == 'rtl' else 'horizontal-lr'
    pts = lambda q: [[round(float(x), 1), round(float(y), 1)] for x, y in q]
    if o.what == 'segment':
        from kraken.configs import SegmentationInferenceConfig
        s = true_names(line_finder(o.model)).predict(im, SegmentationInferenceConfig(text_direction=direction))
        res = {'version': v, 'size': im.size, 'lines': list(outlines(s.lines, pts))}
    else:
        from kraken.configs import RecognitionInferenceConfig
        from kraken.containers import BaselineLine, Segmentation
        from kraken.tasks import RecognitionTaskModel
        with open(o.lines, encoding='utf-8') as f:
            want = json.load(f)
        whole = lambda q: [[round(x), round(y)] for x, y in q]
        seg = Segmentation(type='baselines', imagename='page', text_direction=direction, script_detection=False, regions={}, line_orders=[],
                           lines=[BaselineLine(id=str(l['id']), baseline=whole(l['b']), boundary=whole(l['p'])) for l in want])
        out = []
        # one record a line, in the order given
        for l, r in zip(want, RecognitionTaskModel.load_model(o.model).predict(im, seg, RecognitionInferenceConfig(num_line_workers=0))):
            r = r.logical_order()
            out.append({'id': l['id'], 'chars': [[c, round(float(f), 3), round(float(min(x for x, _ in k)), 1), round(float(max(x for x, _ in k)), 1)]
                                                 for c, f, k in zip(r.prediction, r.confidences, r.cuts)]})
        res = {'version': v, 'lines': out}
    with open(o.out, 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False)


main()
