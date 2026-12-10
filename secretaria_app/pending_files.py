"""Local inbox for historical files awaiting patient assignment."""
from datetime import datetime

SCHEMA = '''CREATE TABLE IF NOT EXISTS pending_files(
 id INTEGER PRIMARY KEY, source TEXT NOT NULL UNIQUE, folder TEXT NOT NULL,
 name TEXT NOT NULL, path TEXT NOT NULL UNIQUE, mime TEXT NOT NULL,
 created_at TEXT NOT NULL, moved_file_id INTEGER REFERENCES files(id));'''

def handle(handler, db, user, path, q, body, post, data, Problem, audit):
    if path == '/api/pending-files' and not post:
        page=max(0,int(q.get('page',0)))
        term=q.get('q','').strip()
        where='moved_file_id IS NULL AND (folder LIKE ? OR name LIKE ?)'
        args=('%'+term+'%','%'+term+'%')
        total=db.execute('SELECT COUNT(*) FROM pending_files WHERE '+where,args).fetchone()[0]
        rows=db.execute('SELECT id,folder,name FROM pending_files WHERE '+where+' ORDER BY folder,name,id LIMIT 10 OFFSET ?',(*args,page*10))
        handler.send(200,{'rows':[dict(r) for r in rows],'total':total,'page':page})
    elif path == '/api/pending-visits' and not post:
        rows=db.execute('SELECT id,date FROM visits WHERE patient_id=? ORDER BY date DESC,id DESC',(q.get('patient'),))
        handler.send(200,[dict(r) for r in rows])
    elif path.startswith('/pending-file/') and not post:
        row=db.execute('SELECT * FROM pending_files WHERE id=?',(path.rsplit('/',1)[-1],)).fetchone()
        if not row: raise Problem('Anexo não encontrado.',404)
        target=(data/row['path']).resolve()
        if not target.is_relative_to(data/'pacientes') or not target.is_file(): raise Problem('Arquivo local não encontrado.',404)
        handler.send_path(200,target,row['mime'],{'Content-Disposition':'inline'})
    elif path == '/api/pending-move' and post:
        handler.writable(user)
        row=db.execute('SELECT * FROM pending_files WHERE id=?',(body.get('id'),)).fetchone()
        if not row: raise Problem('Anexo não encontrado.',404)
        if row['moved_file_id']: raise Problem('Este anexo já foi movido. Atualize a lista.',409)
        pid=body.get('patient_id'); vid=body.get('visit_id') or None
        if not db.execute('SELECT 1 FROM patients WHERE id=?',(pid,)).fetchone(): raise Problem('Selecione um paciente.')
        if vid and not db.execute('SELECT 1 FROM visits WHERE id=? AND patient_id=?',(vid,pid)).fetchone(): raise Problem('Atendimento não pertence ao paciente.')
        target=(data/row['path']).resolve()
        if not target.is_relative_to(data/'pacientes') or not target.is_file(): raise Problem('Arquivo local não encontrado.',404)
        name=row['name']
        if 'receita' in (row['folder']+' '+name).casefold():
            name='RECEITA — '+name
            vid=None
        fid=db.execute('INSERT INTO files(patient_id,visit_id,name,path,mime,created_at) VALUES(?,?,?,?,?,?)',
            (pid,vid,name,row['path'],row['mime'],datetime.now().isoformat(timespec='seconds'))).lastrowid
        db.execute('UPDATE pending_files SET moved_file_id=? WHERE id=?',(fid,row['id']))
        audit(db,user,'mover anexo pendente',f"{row['id']} -> paciente {pid}, atendimento {vid}, arquivo {fid}")
        handler.send(200,{'id':fid,'patient_id':pid})
    else:
        return False
    return True
