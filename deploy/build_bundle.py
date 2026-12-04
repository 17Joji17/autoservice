"""Package the current source for a new server, excluding local data and secrets."""
from io import BytesIO
from pathlib import Path, PurePosixPath
import tarfile
import yaml

root = Path(__file__).resolve().parents[1]
out_dir = root / 'deploy'
compose = yaml.safe_load((root / 'compose.yaml').read_text(encoding='utf-8'))
for name, service in compose['services'].items():
    service['restart'] = 'unless-stopped'
    if name != 'frontend':
        service.pop('ports', None)
pg = compose['services']['postgres']['environment']
pg['POSTGRES_PASSWORD'] = '${POSTGRES_PASSWORD:?Run init-env.sh}'
s3 = compose['services']['minio']['environment']
s3['MINIO_ROOT_USER'] = '${S3_ACCESS_KEY:?Run init-env.sh}'
s3['MINIO_ROOT_PASSWORD'] = '${S3_SECRET_KEY:?Run init-env.sh}'
api = compose['services']['backend']['environment']
api['DATABASE_URL'] = 'postgres://autoservice:${POSTGRES_PASSWORD:?Run init-env.sh}@postgres:5432/autoservice?sslmode=disable'
api['JWT_SECRET'] = '${JWT_SECRET:?Run init-env.sh}'
api['BOOTSTRAP_ADMIN_PASSWORD'] = '${BOOTSTRAP_ADMIN_PASSWORD:?Run init-env.sh}'
api['S3_ACCESS_KEY'] = '${S3_ACCESS_KEY:?Run init-env.sh}'
api['S3_SECRET_KEY'] = '${S3_SECRET_KEY:?Run init-env.sh}'
api['CORS_ORIGIN'] = 'https://${APP_HOST:?Run init-env.sh}'
compose['services']['frontend']['environment']['APP_HOST'] = '${APP_HOST:?Run init-env.sh}'
# Keep the local compose.yaml unchanged. This copy is only for the server bundle.
server_compose = yaml.safe_dump(compose, allow_unicode=True, sort_keys=False)
(out_dir / 'compose.server.yaml').write_text(server_compose, encoding='utf-8', newline='\n')

excluded = {'node_modules', 'dist', 'test-results', 'playwright-report', '__pycache__', '.git', '.codegraph'}
files = []
for folder in ('frontend', 'backend'):
    for path in sorted((root / folder).rglob('*')):
        rel = path.relative_to(root)
        if path.is_symlink() or not path.is_file() or excluded.intersection(rel.parts):
            continue
        if path.name.startswith('.env') or path.suffix.lower() in {'.exe', '.log', '.pyc', '.tsbuildinfo'}:
            continue
        files.append((path, rel.as_posix()))

bundle = out_dir / 'autoservice-server.tar.gz'
with tarfile.open(bundle, 'w:gz') as archive:
    for path, name in files:
        info = archive.gettarinfo(str(path), arcname=name)
        info.uid = info.gid = 0
        info.uname = info.gname = 'root'
        info.mode = 0o644
        with path.open('rb') as stream:
            archive.addfile(info, stream)
    additions = {'compose.yaml': server_compose.encode('utf-8')}
    for name in ('init-env.sh', 'install-docker-ubuntu.sh', 'SERVER_GUIDE.md'):
        additions[name] = (out_dir / name).read_bytes().replace(b'\r\n', b'\n')
    for name, data in additions.items():
        info = tarfile.TarInfo(name)
        info.size = len(data)
        info.mode = 0o755 if name.endswith('.sh') else 0o644
        archive.addfile(info, BytesIO(data))

with tarfile.open(bundle) as archive:
    names = archive.getnames()
    assert 'frontend/package-lock.json' in names
    assert 'backend/migrations/000005_requirements.up.sql' in names
    assert 'backend/scripts/seed_diagnostics.sql' in names
    assert 'compose.yaml' in names
    for name in names:
        p = PurePosixPath(name)
        assert not p.is_absolute() and '..' not in p.parts
        assert not excluded.intersection(p.parts)
        assert not p.name.startswith('.env')
    for name in ('init-env.sh', 'install-docker-ubuntu.sh'):
        data = archive.extractfile(name).read()
        assert b'\r' not in data and not data.startswith(b'\xef\xbb\xbf')
print(f'{bundle}: {len(names)} files, {bundle.stat().st_size} bytes')
