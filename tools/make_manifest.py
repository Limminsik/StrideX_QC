"""관리자 데이터 폴더(private/)의 manifest.json을 만듦. 폴더 하나가 데이터셋 하나, 폴더 이름이 데이터셋 이름.
사용: python tools/make_manifest.py <private 폴더>
"""
import json, sys, pathlib
root = pathlib.Path(sys.argv[1]); sets = []
for d in sorted(p for p in root.iterdir() if p.is_dir()):
    files = sorted(f.relative_to(root).as_posix() for f in d.rglob('*') if f.suffix.lower() in ('.json', '.csv'))
    if files: sets.append({'title': d.name, 'files': files})
(root / 'manifest.json').write_text(json.dumps({'datasets': sets}, ensure_ascii=False, indent=1), encoding='utf-8')
print(len(sets), '개 데이터셋 ·', sum(len(s['files']) for s in sets), '개 파일')
