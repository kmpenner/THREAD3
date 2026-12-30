"""
cli/kraken_train.py - run by `thread3.mjs kraken-train` with the Python of the user's own Kraken (7 or later), here or on
another computer. It calls Kraken's own `ketos train`.

  kraken_train.py FOLDER
      FOLDER/job.json: { model, minutes, epochs, lag, batch, rate, device, service }; train.lst and dev.lst name PAGE files
      -> FOLDER/best.safetensors and FOLDER/result.json { version, device, seconds, unicode, stopped }

A service named in the job is stopped while training runs, to free the graphics memory, and started again whatever happens.
"""
import glob
import json
import os
import shutil
import signal
import subprocess
import sys
import time
import unicodedata
import warnings

warnings.filterwarnings('ignore')


def service(what, name):
    return subprocess.run(['systemctl', '--user', what, name], capture_output=True, text=True)


def unicode_form(path):
    """The form the model writes: letters with their marks in one character (NFC), or apart (NFD)."""
    from kraken.tasks import RecognitionTaskModel
    known = RecognitionTaskModel.load_model(path).net.codec.c2l
    return 'NFC' if sum(len(unicodedata.normalize('NFD', c)) > len(c) for c in known) > 5 else 'NFD'


def upright(folder):
    from PIL import Image, ImageOps
    for f in glob.glob(os.path.join(folder, 'img-*')):
        with Image.open(f) as im:
            if im.getexif().get(0x0112, 1) != 1:
                ImageOps.exif_transpose(im).convert('RGB').save(f, 'PNG')


def pick_device(asked):
    import torch
    if asked:
        return asked
    if torch.cuda.is_available():
        free = torch.cuda.mem_get_info()[0]
        if free > 3.5e9:
            return 'cuda:0'
        print(f'The graphics card has only {free / 1e9:.1f} GB free, so the processor is used, which is much slower', file=sys.stderr)
    return 'cpu'


def train(o):
    from importlib.metadata import version
    v = version('kraken')
    if int(v.split('.')[0]) < 7:
        sys.exit(f'Kraken {v} is too old for this command; it needs version 7 or later')
    upright('.')
    form, device, t0 = unicode_form(o['model']), pick_device(o.get('device')), time.time()
    # --workers 0: with Python 3.14 a few hundred lines otherwise end in "too many fds"
    cmd = [sys.executable, '-c', 'import sys; from kraken.ketos import cli; sys.argv[0] = "ketos"; sys.exit(cli())', '-d', device, '--workers', '0', '-s', '1',
           'train', '-f', 'page', '-i', o['model'], '--resize', 'union', '-u', form, '-t', 'train.lst', '-e', 'dev.lst', '-B', str(o['batch']), '-r', str(o['rate']),
           '-q', 'early', '--lag', str(o['lag']), '-N', str(o['epochs']), '--augment', '-o', 'out']
    stopped = ''
    with open('train.log', 'w') as log:
        child = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT)
        try:
            code = child.wait(timeout=o['minutes'] * 60)
        except subprocess.TimeoutExpired:
            code, stopped = 0, f"after {o['minutes']} minutes, before it had settled"
        finally:
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(20)
                except subprocess.TimeoutExpired:
                    child.kill()
    best = sorted(glob.glob('out/best_*'), key=os.path.getmtime)
    if stopped and not best:
        sys.exit(f"{o['minutes']} minutes were not enough to finish one round of training on this computer: give more with --minutes, or train on another with --on")
    if code or not best:
        with open('train.log', errors='replace') as f:
            text = f.read()
        said = [x.strip() for x in text.replace('\r', '\n').split('\n') if x.strip()]
        why = [x for x in said if 'rror' in x or 'memory' in x]
        sys.exit('Training failed: ' + ((why or said or ['no message'])[-1])[:400])
    shutil.move(best[-1], 'best.safetensors')
    shutil.rmtree('out', ignore_errors=True)
    with open('result.json', 'w') as f:
        json.dump({'version': v, 'device': device, 'seconds': round(time.time() - t0), 'unicode': form, 'stopped': stopped}, f)


def main():
    os.chdir(sys.argv[1])
    with open('job.json', encoding='utf-8') as f:
        o = json.load(f)

    def leave(*_):
        sys.exit('Training was stopped')
    for s in ('SIGTERM', 'SIGINT', 'SIGHUP'):
        if hasattr(signal, s):
            signal.signal(getattr(signal, s), leave)
    name = o.get('service')
    if not name:
        return train(o)
    # only a service that was running is stopped, and only such a one is started again
    if service('is-active', name).returncode != 0:
        print(f'{name} was not running, so it was left alone', file=sys.stderr)
        return train(o)
    try:
        r = service('stop', name)
        if r.returncode:
            sys.exit(f'{name} could not be stopped: {r.stderr.strip()}')
        time.sleep(3)
        train(o)
    finally:
        r = service('start', name)
        print(f'{name} was started again' if r.returncode == 0 else f'{name} COULD NOT BE STARTED AGAIN: {r.stderr.strip()}', file=sys.stderr)


main()
