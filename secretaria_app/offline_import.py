"""Administrator-only, resumable import scoped to the Secretaria database."""
import base64,hashlib,json,os,re,shutil,sqlite3
from datetime import datetime
from pathlib import Path
from . import core

TABLES=('users','patients','products','suppliers','visits','items','files','pending_files','audit')
def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()
def target_path(relative,job):
    if not isinstance(relative,str) or '\\' in relative or not relative.startswith('pacientes/import-'+job+'/'):
        raise core.Problem('Destino de arquivo inválido.')
    path=(core.DATA/relative).resolve()
    if not path.is_relative_to(core.DATA/'pacientes'/('import-'+job)):raise core.Problem('Caminho inválido.')
    return path
def counts(db):
    result={t:db.execute('SELECT COUNT(*) FROM '+t).fetchone()[0] for t in TABLES}
    result['pending']=db.execute('SELECT COUNT(*) FROM pending_files WHERE moved_file_id IS NULL').fetchone()[0]
    return result
def handle_import(db,user,body):
    job=body.get('id','')
    if not isinstance(job,str) or not re.fullmatch('[a-f0-9]{32}',job):raise core.Problem('Identificação da importação inválida.')
    folder=core.DATA/'imports'/job;manifest_path=folder/'manifest.json';snapshot=folder/'snapshot.sqlite'
    action=body.get('action')
    if action=='begin':
        manifest=body.get('manifest',{});files=manifest.get('files',[])
        if not isinstance(files,list) or not 1<=len(files)<=20000:raise core.Problem('Lista de arquivos inválida.')
        unique=set()
        for entry in files:
            target_path(entry['path'],job)
            if entry['path'] in unique:raise core.Problem('Arquivo repetido no manifesto.')
            unique.add(entry['path'])
            if type(entry['size']) is not int or not 0<=entry['size']<=25*1024*1024 or not re.fullmatch('[a-f0-9]{64}',entry['sha256']):raise core.Problem('Metadados inválidos.')
        if not re.fullmatch('[a-f0-9]{64}',manifest.get('database_sha256','')) or not 0<manifest.get('database_size',0)<=100*1024*1024:raise core.Problem('Banco inválido.')
        if manifest_path.exists():
            if json.loads(manifest_path.read_text())!=manifest:raise core.Problem('Importação existente possui outro manifesto.',409)
        else:
            required=sum(e['size'] for e in files)+manifest['database_size']*3+20*1024*1024
            if shutil.disk_usage(core.DATA).free<required:raise core.Problem('Espaço insuficiente no disco persistente.',409)
            folder.mkdir(parents=True,exist_ok=True)
            manifest_path.write_text(json.dumps(manifest,ensure_ascii=False),encoding='utf-8')
        return {'ok':True,'files':len(files),'free_bytes':shutil.disk_usage(core.DATA).free}
    if not manifest_path.is_file():raise core.Problem('Inicie a importação primeiro.',404)
    manifest=json.loads(manifest_path.read_text(encoding='utf-8'));entries={e['path']:e for e in manifest['files']}
    db.execute('CREATE TABLE IF NOT EXISTS secretaria_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)')
    completed=db.execute('SELECT value FROM secretaria_meta WHERE key=?',('offline_import:'+job,)).fetchone()
    if completed:
        if action not in ('status','commit'):raise core.Problem('Importação já concluída.',409)
        return {'state':'committed','counts':counts(db)}
    if action=='status':
        received=[path for path,e in entries.items() if target_path(path,job).is_file() and target_path(path,job).stat().st_size==e['size']]
        return {'state':'uploading','received':received,'snapshot':snapshot.is_file(),'counts':counts(db),'free_bytes':shutil.disk_usage(core.DATA).free}
    if action in ('snapshot','batch'):
        rows=body.get('files',[]) if action=='batch' else [{'path':'database','content':body.get('content','')}]
        if not isinstance(rows,list) or not 1<=len(rows)<=200:raise core.Problem('Lote inválido.')
        saved=[]
        for row in rows:
            key=row['path']
            if action=='snapshot':target=snapshot;expected={'size':manifest['database_size'],'sha256':manifest['database_sha256']}
            else:
                if key not in entries:raise core.Problem('Arquivo fora do manifesto.')
                target=target_path(key,job);expected=entries[key]
            try:content=base64.b64decode(row['content'],validate=True)
            except (ValueError,TypeError):raise core.Problem('Conteúdo inválido.')
            if len(content)!=expected['size'] or hashlib.sha256(content).hexdigest()!=expected['sha256']:raise core.Problem('Integridade do arquivo inválida.')
            target.parent.mkdir(parents=True,exist_ok=True)
            temp=target.with_name(target.name+'.part');temp.write_bytes(content);os.replace(temp,target);saved.append(key)
        return {'ok':True,'received':len(saved)}
    if action!='commit':raise core.Problem('Operação inválida.')
    if not snapshot.is_file() or digest(snapshot)!=manifest['database_sha256']:raise core.Problem('Banco ainda não foi recebido corretamente.')
    for path,e in entries.items():
        target=target_path(path,job)
        if not target.is_file() or target.stat().st_size!=e['size'] or digest(target)!=e['sha256']:raise core.Problem('Há anexos ausentes ou incompletos. Retome o envio.',409)
    with sqlite3.connect(snapshot) as check:
        if check.execute('PRAGMA quick_check').fetchone()[0]!='ok' or check.execute('PRAGMA foreign_key_check').fetchall():raise core.Problem('Banco de origem inconsistente.')
        if not check.execute("SELECT 1 FROM users WHERE role='ADM' AND active=1").fetchone():raise core.Problem('Banco sem administrador ativo.')
        paths={r[0] for r in check.execute('SELECT path FROM files UNION SELECT path FROM pending_files')}
        if paths!=set(entries):raise core.Problem('Anexos do banco não correspondem ao manifesto.')
        expected_counts=counts(check)
    backup=core.DATA/'backups'/('antes-importacao-'+job+'.sqlite')
    with sqlite3.connect(backup) as dest:db.backup(dest)
    db.execute('ATTACH DATABASE ? AS offline_source',(str(snapshot),))
    try:
        db.execute('BEGIN IMMEDIATE')
        for table in reversed(TABLES):db.execute('DELETE FROM '+table)
        for table in TABLES:
            columns=[r[1] for r in db.execute('PRAGMA table_info('+table+')')]
            column_list=','.join('"'+c+'"' for c in columns)
            db.execute('INSERT INTO main.'+table+' ('+column_list+') SELECT '+column_list+' FROM offline_source.'+table)
        if db.execute('PRAGMA main.foreign_key_check').fetchall():raise core.Problem('A importação violaria vínculos do banco.')
        for key,value in expected_counts.items():
            if counts(db)[key]!=value:raise core.Problem('Contagem divergente na importação.')
        db.execute('INSERT INTO secretaria_meta(key,value) VALUES(?,?)',('offline_import:'+job,datetime.now().isoformat()))
        db.execute("INSERT OR REPLACE INTO secretaria_meta(key,value) VALUES('presentation_imported',?)",(datetime.now().isoformat(),))
        db.commit()
    except Exception:
        db.rollback();raise
    finally:db.execute('DETACH DATABASE offline_source')
    core.SESSIONS.clear()
    core._queue_backup()
    return {'state':'committed','counts':counts(db),'login_required':True}
