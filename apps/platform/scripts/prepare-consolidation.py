"""Prepare, never deploy: import SQL and config derived from exact local production settings."""
import argparse, json, pathlib, hashlib, subprocess, shutil, datetime, re
ROOT=pathlib.Path(__file__).resolve().parents[3]
NAMES=['articles','abcde','differential','skills','news','algorithms','changes','events','guide','materials','meetings','knowledgeModules','organSystems','literatureCategories']
PUBLIC_FILES=['index.html','wissen.html','praxisanleiter.html','lehrmeinung.html','administration.html','portal.js','portal.css','portal-data.js','academy.js','academy.css','knowledge-seed.js','diagnostic-theory.js']
def sql(s): return "'" + str(s).replace("'", "''") + "'"
def main():
 raise SystemExit("Historische Importhilfe: Migration abgeschlossen. Nicht erneut importieren oder alte Worker konfigurieren.")

def historical_main():
 p=argparse.ArgumentParser()
 p.add_argument('--source',required=True,type=pathlib.Path,help='Fresh local clone of literatur-1020')
 p.add_argument('--wissen-id',required=True,help='UUID of new separate knowledge D1')
 p.add_argument('--sync-public',action='store_true',help='Copy only known public frontend files and assets from fresh clone')
 p.add_argument('--origin',default='https://rs-digital-platform.simon-halas-sh.workers.dev')
 a=p.parse_args()
 if not re.fullmatch(r'[0-9a-fA-F-]{36}',a.wissen_id): p.error('Invalid D1 UUID')
 source=a.source.resolve()
 remote=subprocess.check_output(['git','-C',str(source),'remote','get-url','origin'],text=True).strip()
 if not re.search(r'github\.com[:/]1020-Andorf/literatur-1020(?:\.git)?$',remote,re.I): p.error('Unexpected source repository')
 commit=subprocess.check_output(['git','-C',str(source),'rev-parse','HEAD'],text=True).strip()
 if subprocess.check_output(['git','-C',str(source),'status','--porcelain'],text=True).strip():p.error('Source clone is not clean')
 cfgpath=ROOT/'apps/platform/wrangler.platform.local.jsonc'
 cfg=json.loads(cfgpath.read_text(encoding='utf-8-sig'))
 if cfg.get('name')!='rs-digital-platform':p.error('Incorrect target Worker')
 if not any(x.get('binding')=='DB' and x.get('database_id') and 'BITTE' not in x['database_id'] for x in cfg.get('d1_databases',[])):p.error('Missing existing examination D1 binding')
 if any(x.get('database_id')==a.wissen_id and x['binding']=='DB' for x in cfg['d1_databases']):p.error('Do not use the examination database for knowledge')
 if cfg.get('migrations') or cfg.get('exports') or cfg.get('durable_objects'):p.error('Unexpected existing destination DO; stop and inspect before transfer')
 if not any(x.get('binding')=='VITASIM' and x.get('service')=='rs-digital-vitasim-pilot' for x in cfg.get('services',[])):p.error('Missing original VitaSim service')
 cfg['d1_databases']=[x for x in cfg['d1_databases'] if x.get('binding')!='WISSEN_DB']+[{'binding':'WISSEN_DB','database_name':'rs-digital-wissen','database_id':a.wissen_id,'migrations_dir':'../wissen/migrations'}]
 for key in list(cfg.get('vars',{})):
  if key.startswith('WISSEN_GITHUB_') or key in ('WISSEN_PUBLIC_BASE_URL','WISSEN_CONTENT_PREFIX'):cfg['vars'].pop(key)
 # Do not silently schedule new tasks or change existing paid resources.
 stage=ROOT/'apps/platform/wrangler.consolidated.local.jsonc'
 final=ROOT/'apps/platform/wrangler.single-worker.local.jsonc'
 now=datetime.datetime.now(datetime.timezone.utc).isoformat()
 statements=['DELETE FROM knowledge_import_parts;']
 snapshots={}
 for name in NAMES:
  raw=json.loads((source/'data'/f'{name}.json').read_text(encoding='utf-8-sig'))
  if not isinstance(raw,list):p.error('Not an array: '+name)
  text=json.dumps(raw,ensure_ascii=False,separators=(',',':'))
  # Only rewrite references to assets known to have been copied to the repository.
  for prefix in ('https://1020-andorf.github.io/literatur-1020/assets/','https://raw.githubusercontent.com/1020-Andorf/literatur-1020/main/assets/'):
   text=text.replace(prefix,a.origin.rstrip('/')+'/wissen/assets/')
  if len(text.encode())>1500000:p.error('Collection too large: '+name)
  snapshots[name]=json.loads(text)
  for part,i in enumerate(range(0,len(text),16000)):
   statements.append(f'INSERT INTO knowledge_import_parts VALUES({sql(name)},{part},{sql(text[i:i+16000])});')
  sha=hashlib.sha1(text.encode()).hexdigest()
  statements.append(f"INSERT OR IGNORE INTO knowledge_content SELECT {sql(name)},{sql(sha)},group_concat(data,''),{sql(now)},{sql('GitHub-Import '+commit)},{sql('migration')} FROM (SELECT data FROM knowledge_import_parts WHERE name={sql(name)} ORDER BY part);")
  statements.append(f"DELETE FROM knowledge_import_parts WHERE name={sql(name)};")
 if a.sync_public:
  target=ROOT/'apps/wissen'
  for name in PUBLIC_FILES:
   if not (source/name).is_file() or (source/name).is_symlink():p.error('Missing public frontend file: '+name)
  if not (source/'assets').is_dir() or any(x.is_symlink() for x in (source/'assets').rglob('*')):p.error('Unexpected asset tree')
  for name in PUBLIC_FILES:shutil.copy2(source/name,target/name)
  shutil.copytree(source/'assets',target/'assets',dirs_exist_ok=True)
  # Public fallback snapshot; live attendance remains solely in D1.
  for name,items in snapshots.items():
   if name=='events':
    items=[{k:v for k,v in item.items() if k not in ('attendees','waitlist')} for item in items]
   (target/'data'/f'{name}.json').write_text(json.dumps(items,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
  for name in ('site','skilltraining'):
   src=source/'data'/f'{name}.json'
   if src.is_file():json.loads(src.read_text(encoding='utf-8-sig'));shutil.copy2(src,target/'data'/src.name)
 out=ROOT/'.runtime';out.mkdir(exist_ok=True)
 (out/'wissen-import.sql').write_text('\n'.join(statements)+'\n',encoding='utf-8')
 cfg["main"]="src/bridge.mjs"
 stage.write_text(json.dumps(cfg,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
 cfg['services']=[x for x in cfg.get('services',[]) if x.get('binding')!='VITASIM']
 if not cfg['services']:cfg.pop('services')
 cfg["main"]="src/index.mjs"
 cfg['durable_objects']={'bindings':[{'name':'ROOMS','class_name':'TrainingRoom'}]}
 cfg['migrations']=[{'tag':'vitasim-transfer-1','transferred_classes':[{'from':'TrainingRoom','from_script':'rs-digital-vitasim-pilot','to':'TrainingRoom'}]}]
 final.write_text(json.dumps(cfg,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
 print('Quellcommit:',commit)
 print('14 Sammlungen; Import überschreibt keine bestehenden D1-Inhalte.')
 print('Erzeugt:',stage.name,final.name,'.runtime/wissen-import.sql')
 print('Dateien prüfen. Es wurde NICHTS deployt.')
if __name__=='__main__':main()
