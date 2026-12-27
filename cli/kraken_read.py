"""
cli/kraken_read.py - run by `thread3.mjs kraken` with the Python of the user's own Kraken (7 or later).
Nothing here is part of Kraken; it only calls its public task API.

  kraken_read.py segment IMAGE OUT.json --direction rtl|ltr [--model FILE] [--threads N]
      -> { version, size: [w, h], lines: [{ b: baseline, p: outline }] }, in pixels of the upright image.
         Without --model, Kraken's own line finder
  kraken_read.py read IMAGE OUT.json --lines LINES.json --model FILE --direction rtl|ltr [--threads N]
      LINES.json: [{ id, b, p }]
      -> { version, lines: [{ id, chars: [[char, confidence, x0, x1], ...] }] }, characters in reading order
"""
import argparse
import json
import sys
import warnings

warnings.filterwarnings('ignore')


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
        from kraken.tasks import SegmentationTaskModel
        s = SegmentationTaskModel.load_model(o.model).predict(im, SegmentationInferenceConfig(text_direction=direction))
        res = {'version': v, 'size': im.size, 'lines': [{'b': pts(l.baseline), 'p': pts(l.boundary)} for l in s.lines if l.baseline and l.boundary]}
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
