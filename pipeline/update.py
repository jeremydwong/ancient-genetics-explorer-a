#!/usr/bin/env python3
# update.py: look for a newer release of the Allen Ancient DNA Resource and rebuild data/ from it.
#
#   python3 pipeline/update.py --check        one small request: is there a release newer than the one the site was built from?
#   python3 pipeline/update.py                if there is: download it, rebuild, check the result, put it in data/
#   python3 pipeline/update.py --force        rebuild even when the release has not changed
#   python3 pipeline/update.py --no-install   stop after building and checking; the new files stay in pipeline/work/site_data
#
# What it needs: Python 3 with numpy, about 20 GB of free disk (the release is kept in pipeline/work,
# which git ignores), and a few minutes of computing after the download. --check needs only Python.
#
# Nothing is published. When it finishes, look at the site on your own machine, then commit and push data/.
#
# The three ways a new release usually breaks the build, and what this script says when it happens:
#   the release's files were renamed            it lists the names it found          -> edit WANTED below
#   the annotation file's columns moved         it says which, and where they went   -> edit the numbers at the top of common.py
#   a group was renamed, emptying a reference   it names the reference population    -> edit its patterns in tables.py

import argparse, hashlib, json, os, re, shutil, subprocess, sys, time
import urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('ADNA_WORK', os.path.join(HERE, 'work'))
RAW = os.path.join(WORK, 'raw', '')
BUILD = os.path.join(WORK, 'build', '')
STAGING = os.path.join(WORK, 'site_data', '')          # the rebuilt files, before they replace data/
SITE = os.path.join(HERE, '..', 'data', '')

DATAVERSE = 'https://dataverse.harvard.edu'
DATASET_DOI = 'doi:10.7910/DVN/FFIDCW'                 # the Allen Ancient DNA Resource

# The release files the build reads: the name each is saved under, and a pattern for its name in the release.
# (v66.p1 names look like "v66.p1_2M.aadr.patch.PUB.geno".)
WANTED = [
    ('2M.anno',      r'^v[^_]+_2M\.aadr(\.patch)?\.PUB\.anno$'),
    ('2M.ind',       r'^v[^_]+_2M\.aadr(\.patch)?\.PUB\.ind$'),
    ('2M.snp',       r'^v[^_]+_2M\.aadr(\.patch)?\.PUB\.snp$'),
    ('2M.geno',      r'^v[^_]+_2M\.aadr(\.patch)?\.PUB\.geno$'),
    ('HO.anno',      r'^v[^_]+_HO\.aadr(\.patch)?\.PUB\.anno$'),
    ('HO.ind',       r'^v[^_]+_HO\.aadr(\.patch)?\.PUB\.ind$'),
    ('HO.snp',       r'^v[^_]+_HO\.aadr(\.patch)?\.PUB\.snp$'),
    ('HO.geno',      r'^v[^_]+_HO\.aadr(\.patch)?\.PUB\.geno$'),
    ('HOcompat.snp', r'^v[^_]+_compatibility_HO\.aadr(\.patch)?\.PUB\.snp$'),
]

# Files from elsewhere that do not change with the release. Fetched once.
EXTRA = [
    ('PGS005281.txt.gz', 'https://ftp.ebi.ac.uk/pub/databases/spot/pgs/scores/PGS005281/ScoringFiles/Harmonized/PGS005281_hmPOS_GRCh37.txt.gz'),
]

STAGES = ['stage_a.py', 'stage_b.py', 'stage_c.py']
BUILT_FILES = ['samples_1.json', 'samples_2.json', 'pubs.json', 'panel.json', 'harvard.json']
BUILT_FOLDERS = ['ref', 'geno']

MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
CHUNK = 4 << 20
RETRIES = 6


# ---------------------------------------------------------------- small helpers

def say(*words):
    print(*words, flush=True)

def size_text(n):
    for unit in ['bytes', 'KB', 'MB', 'GB']:
        if n < 1024 or unit == 'GB': return ('%.1f %s' % (n, unit)) if unit != 'bytes' else '%d bytes' % n
        n /= 1024.0

def web_open(url, start=0):
    headers = {'User-Agent': 'aadr-update-script'}
    if start: headers['Range'] = 'bytes=%d-' % start
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120)

def md5_of(path):
    digest = hashlib.md5()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(CHUNK), b''): digest.update(block)
    return digest.hexdigest()

def json_read(path, otherwise=None):
    try:
        with open(path, encoding='utf-8') as f: return json.load(f)
    except (OSError, ValueError):
        return otherwise


# ---------------------------------------------------------------- which release is out, which one we built

def release_latest():
    with web_open(DATAVERSE + '/api/datasets/:persistentId/?persistentId=' + DATASET_DOI) as response:
        version = json.load(response)['data']['latestVersion']
    listed = [f['dataFile'] for f in version['files']]

    files, missing = {}, []
    for save_as, pattern in WANTED:
        found = [f for f in listed if re.search(pattern, f['filename'])]
        if len(found) == 1: files[save_as] = dict(id=found[0]['id'], name=found[0]['filename'], size=found[0]['filesize'], md5=found[0].get('md5', ''))
        else: missing.append((save_as, pattern, len(found)))

    # the release's own name is the start of its file names: "v66.p1_..."
    tags = [m.group(1) for m in (re.match(r'(v\d+(?:\.[A-Za-z0-9]+)*)_', f['filename']) for f in listed) if m]
    tag = max(set(tags), key=tags.count) if tags else '?'
    when = version.get('releaseTime', '')[:10]          # 2026-06-08
    month = MONTHS[int(when[5:7]) - 1] + ' ' + when[:4] if len(when) == 10 else ''
    return dict(tag=tag, version='%s.%s' % (version.get('versionNumber'), version.get('versionMinorNumber')), date=when,
                text='AADR %s (%s)' % (tag, month), files=files, missing=missing, names=sorted(f['filename'] for f in listed))

def release_built():
    panel = json_read(SITE + 'panel.json', {})
    text = panel.get('release', '')
    tag = panel.get('release_tag') or (re.search(r'v\d+(?:\.[A-Za-z0-9]+)*', text) or [''])[0]
    return dict(tag=tag, version=panel.get('source_version', ''), text=text or 'nothing yet')

def release_is_new(latest, built):
    if latest['tag'] != built['tag']: return True
    return bool(built['version']) and latest['version'] != built['version']      # same name, files replaced


# ---------------------------------------------------------------- downloading

# Fetch url into path. Picks up where an interrupted download stopped, and retries when the line drops.
def download(url, path, size, md5):
    part = path + '.part'
    have = os.path.getsize(part) if os.path.exists(part) else 0
    if size and have > size: have = 0
    tries, shown = 0, 0
    while not size or have < size:
        try:
            with web_open(url, have) as response:
                if have and response.status != 206: have = 0             # the server ignored our "resume from here"
                with open(part, 'ab' if have else 'wb') as out:
                    while True:
                        block = response.read(CHUNK)
                        if not block: break
                        out.write(block); have += len(block); tries = 0
                        if time.time() - shown > 5:
                            shown = time.time()
                            say('    %s of %s' % (size_text(have), size_text(size) if size else '?'))
            if not size: break
        except (urllib.error.URLError, OSError, ValueError) as problem:
            tries += 1
            if tries > RETRIES: sys.exit('Download of %s kept failing: %s' % (os.path.basename(path), problem))
            say('    interrupted (%s); trying again in %d s' % (problem, 5 * tries))
            time.sleep(5 * tries)
            have = os.path.getsize(part) if os.path.exists(part) else 0
    if md5 and md5_of(part) != md5:
        os.remove(part)
        sys.exit('%s arrived damaged (checksum differs). Run the script again to fetch it afresh.' % os.path.basename(path))
    os.replace(part, path)

def raw_fetch(release):
    os.makedirs(RAW, exist_ok=True)
    verified = json_read(RAW + 'verified.json', {})          # file name -> checksum it was last seen to have
    todo = []
    for save_as, pattern in WANTED:
        f, path = release['files'][save_as], RAW + save_as
        right_size = os.path.exists(path) and os.path.getsize(path) == f['size']
        if right_size and verified.get(save_as) == f['md5']: continue
        if right_size and md5_of(path) == f['md5']:           # put there by hand, or by an older run
            verified[save_as] = f['md5']
            continue
        todo.append(save_as)
    with open(RAW + 'verified.json', 'w') as out: json.dump(verified, out, indent=1)

    need = sum(release['files'][name]['size'] for name in todo)
    free = shutil.disk_usage(RAW).free
    if need + (3 << 30) > free:
        sys.exit('Not enough disk: %s to download plus 3 GB to work in, but only %s free in %s' % (size_text(need), size_text(free), WORK))
    say('Release files: %d already here, %d to download (%s)' % (len(WANTED) - len(todo), len(todo), size_text(need)))

    for save_as in todo:
        f = release['files'][save_as]
        say('  %s  <-  %s  (%s)' % (save_as, f['name'], size_text(f['size'])))
        download('%s/api/access/datafile/%d' % (DATAVERSE, f['id']), RAW + save_as, f['size'], f['md5'])
        verified[save_as] = f['md5']
        with open(RAW + 'verified.json', 'w') as out: json.dump(verified, out, indent=1)

    for save_as, url in EXTRA:
        if os.path.exists(RAW + save_as): continue
        say('  %s  <-  %s' % (save_as, url))
        download(url, RAW + save_as, 0, '')


# ---------------------------------------------------------------- building

def columns_check():
    sys.path.insert(0, HERE)
    from common import columns_moved
    wrong = []
    for name in ['2M.anno', 'HO.anno']:
        wrong += ['%s: %s' % (name, complaint) for complaint in columns_moved(RAW + name)]
    return wrong

def build(release):
    os.makedirs(BUILD, exist_ok=True)
    shutil.rmtree(STAGING, ignore_errors=True)
    os.makedirs(STAGING)
    env = dict(os.environ, ADNA_WORK=WORK, ADNA_SITE=STAGING,
               ADNA_RELEASE=release['text'], ADNA_RELEASE_TAG=release['tag'], ADNA_SOURCE_VERSION=release['version'])
    for stage in STAGES:
        log = BUILD + stage.replace('.py', '.log')
        say('Running %s  (log: %s)' % (stage, log))
        started = time.time()
        with open(log, 'w') as out:
            code = subprocess.call([sys.executable, stage], cwd=HERE, env=env, stdout=out, stderr=subprocess.STDOUT)
        lines = open(log, errors='replace').read().splitlines()
        empty = [line.split()[-1] for line in lines if line.startswith('!! EMPTY REF')]
        if empty:
            say('These reference populations found no members in this release: ' + ', '.join(empty))
            say('Their groups were probably renamed. Look the new names up in %s2M.anno and edit the patterns in tables.py.' % RAW)
            return False
        if code:
            say('%s failed. The end of its log:' % stage)
            for line in lines[-15:]: say('    ' + line)
            return False
        say('  done in %d s' % (time.time() - started))
    harvard_stamp(release)
    return True

# The page can fetch one person's whole record straight from Dataverse. The build wrote where each
# person sits in the release files; here we add which Dataverse files those are.
def harvard_stamp(release):
    info = json_read(STAGING + 'harvard.json')
    for entry in info['files']:
        f = release['files'][entry['raw']]
        entry.update(file_id=f['id'], file_name=f['name'], file_bytes=f['size'])
    with open(STAGING + 'harvard.json', 'w') as out: json.dump(info, out, separators=(',', ':'))


# ---------------------------------------------------------------- checking the result, and saying what changed

def people_of(folder, name):
    table = json_read(folder + name)
    if not table: return None
    at = {column: k for k, column in enumerate(table['columns'])}
    return dict(count=len(table['rows']), groups=set(row[at['group']] for row in table['rows']),
                with_genome=sum(1 for row in table['rows'] if row[at['pack']] >= 0))

def result_check():
    problems = []
    panel = json_read(STAGING + 'panel.json')
    if not panel: return ['panel.json is missing or unreadable']
    for name in panel['packs']:
        if not os.path.exists(STAGING + 'geno/' + name): problems.append('genome pack %s is listed but missing' % name)
    for ref in panel['refs']:
        if not os.path.exists(STAGING + 'ref/' + ref['key'] + '.json'): problems.append('reference %s has no file' % ref['key'])
        if ref['covered'] < 0.5: problems.append('reference %s has data at only %d%% of SNPs' % (ref['key'], 100 * ref['covered']))
    if 'distance_scale' not in panel: problems.append('panel.json has no distance scale (stage_c did not finish)')
    for entry in (json_read(STAGING + 'harvard.json') or {}).get('files', [{}]):
        people_in_file = (entry.get('file_bytes', 0) - 48) / max(entry.get('record_bytes', 1), 1)
        if not entry.get('file_id') or people_in_file != int(people_in_file) or max(entry['rows']) >= people_in_file:
            problems.append('harvard.json does not fit the release file %s' % entry.get('raw', '?'))
    for name in ['samples_1.json', 'samples_2.json']:
        new, old = people_of(STAGING, name), people_of(SITE, name)
        if not new: problems.append(name + ' is missing or unreadable')
        elif old and new['count'] < 0.9 * old['count']:
            problems.append('%s lost more than a tenth of its people (%d -> %d)' % (name, old['count'], new['count']))

    # the browser's own statistics code must be able to read the new files
    node = shutil.which('node')
    if node and not problems:
        run = subprocess.run([node, os.path.join(HERE, 'test_genetics.js'), STAGING], capture_output=True, text=True)
        if run.returncode: problems.append('test_genetics.js failed on the new files:\n' + run.stderr[-600:])
    return problems

def changes_report():
    say('\nWhat changed')
    for name, title in [('samples_1.json', 'Dataset 1 (ancient and sequenced)'), ('samples_2.json', 'Dataset 2 (Human Origins array)')]:
        new, old = people_of(STAGING, name), people_of(SITE, name) or dict(count=0, groups=set(), with_genome=0)
        added, gone = sorted(new['groups'] - old['groups']), sorted(old['groups'] - new['groups'])
        say('  %s: %d -> %d people, %d -> %d with a genome on the page' % (title, old['count'], new['count'], old['with_genome'], new['with_genome']))
        if added: say('    %d new groups, such as: %s' % (len(added), ', '.join(added[:8])))
        if gone:  say('    %d groups no longer present, such as: %s' % (len(gone), ', '.join(gone[:8])))
    new_pubs, old_pubs = json_read(STAGING + 'pubs.json', {}), json_read(SITE + 'pubs.json', {})
    added = sorted(set(new_pubs) - set(old_pubs))
    if added: say('  %d new source papers, such as: %s' % (len(added), ', '.join(added[:8])))
    old_refs = {ref['key']: ref['people'] for ref in (json_read(SITE + 'panel.json', {}).get('refs') or [])}
    moved = ['%s %d -> %d' % (ref['key'], old_refs.get(ref['key'], 0), ref['people'])
             for ref in json_read(STAGING + 'panel.json')['refs'] if old_refs.get(ref['key']) != ref['people']]
    if moved: say('  Reference populations whose membership changed: ' + ', '.join(moved))

def install():
    os.makedirs(SITE, exist_ok=True)
    for name in BUILT_FILES: shutil.copyfile(STAGING + name, SITE + name)
    for folder in BUILT_FOLDERS:
        shutil.rmtree(SITE + folder, ignore_errors=True)
        shutil.copytree(STAGING + folder, SITE + folder)


# ---------------------------------------------------------------- the run

def main():
    parser = argparse.ArgumentParser(description='Rebuild the site data from the newest AADR release.')
    parser.add_argument('--check', action='store_true', help='only report whether a newer release exists (exit code 10 if so)')
    parser.add_argument('--force', action='store_true', help='rebuild even if the release has not changed')
    parser.add_argument('--no-install', action='store_true', help='leave the rebuilt files in the work folder')
    args = parser.parse_args()

    latest, built = release_latest(), release_built()
    new = release_is_new(latest, built)
    say('Site was built from:   %s' % built['text'])
    say('Newest release:        %s, published %s (Dataverse version %s)' % (latest['text'], latest['date'], latest['version']))
    say('A newer release is available.' if new else 'The site is up to date.')
    if args.check: sys.exit(10 if new else 0)
    if not new and not args.force: return

    if latest['missing']:
        say('\nThe release does not have the files this script expects:')
        for save_as, pattern, found in latest['missing']: say('  %-13s pattern %s matched %d files' % (save_as, pattern, found))
        say('Files in the release:')
        for name in latest['names']: say('  ' + name)
        sys.exit('Edit WANTED at the top of update.py to match the new names.')

    raw_fetch(latest)

    wrong = columns_check()
    if wrong:
        say('\nThe annotation file is laid out differently in this release:')
        for complaint in wrong: say('  ' + complaint)
        sys.exit('Edit the column numbers at the top of common.py, then run again (nothing is downloaded twice).')

    if not build(latest): sys.exit('\nThe build did not finish. data/ was left untouched.')

    problems = result_check()
    if problems:
        say('\nThe rebuilt files failed their checks:')
        for problem in problems: say('  ' + problem)
        sys.exit('data/ was left untouched. The rebuilt files are in ' + STAGING)

    changes_report()
    if args.no_install:
        say('\nChecks passed. The rebuilt files are in %s; data/ was left untouched.' % STAGING)
        return
    install()
    say('\nChecks passed and data/ now holds %s. Next:' % latest['text'])
    say('  1. serve the folder and look at the site:   python3 -m http.server 8000')
    say('  2. reread "About the data" in js/content.js: its round numbers were written for an earlier release')
    say('  3. commit and push data/ to the branch the site is served from')

if __name__ == '__main__':
    main()
