from pathlib import Path
import re, json, html, sys

SRC=Path('index.html')
# Generated machine files may contain deliberately enriched, verified fields and
# curated prose. A generator maintenance release must not discard those fields.
refresh_existing='--refresh-existing' in sys.argv[1:]
prior_knowledge_path=Path('teacher-knowledge.json')
prior_catalog_path=Path('teacher-catalog.jsonld')
prior_knowledge=json.loads(prior_knowledge_path.read_text(encoding='utf-8')) if prior_knowledge_path.exists() else {}
prior_profiles={p['id']:p for p in prior_knowledge.get('profiles',[])}
prior_catalog=json.loads(prior_catalog_path.read_text(encoding='utf-8')) if prior_catalog_path.exists() else {}
prior_people={p['@id']:p for p in prior_catalog.get('@graph',[]) if p.get('@type')=='Person'}
SCHOOL='https://www.magyariskola.at/#organization'
s=SRC.read_text(encoding='utf-8')

TAG=re.compile(r'<[^>]+>')
def text(x):
    x=re.sub(r'<br\s*/?>',' ',x,flags=re.I)
    return ' '.join(html.unescape(TAG.sub(' ',x)).split())

def first(pattern, block, default=''):
    m=re.search(pattern,block,re.S|re.I)
    return text(m.group(1)) if m else default

def links(block):
    out=[]
    for href,body in re.findall(r'<a\b[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>',block,re.S|re.I):
        label=text(body)
        if href.startswith('#') or not label: continue
        out.append({'label':label,'url':html.unescape(href)})
    seen=set(); uniq=[]
    for x in out:
        key=(x['label'],x['url'])
        if key not in seen: seen.add(key); uniq.append(x)
    return uniq

profiles=[]
for pid,block in re.findall(r'<article class="profile" id="([^"]+)">(.*?)</article>',s,re.S):
    name=first(r'<h2[^>]*>(.*?)</h2>',block)
    role=first(r'<div class="eyebrow"[^>]*>(.*?)</div>',block)
    summary=first(r'<p class="role"[^>]*>(.*?)</p>',block)
    sections=[]
    for sec in re.findall(r'<section(?:\s+class="[^"]*")?[^>]*>(.*?)</section>',block,re.S|re.I):
        h=first(r'<h3[^>]*>(.*?)</h3>',sec)
        paras=[text(p) for p in re.findall(r'<p[^>]*>(.*?)</p>',sec,re.S|re.I)]
        paras=[p for p in paras if p]
        if h and paras and h.lower() not in {'válogatott sajtóanyagok és interjúk'}:
            sections.append({'heading':h,'paragraphs':paras})
    all_links=links(block)
    program_links=[x for x in all_links if ('programvalaszto.magyariskola.at' in x['url'] or '/event-details/' in x['url'] or 'zenebona.magyariskola.at' in x['url'] or 'taltosdob.magyariskola.at' in x['url'])]
    source_links=[x for x in all_links if x not in program_links]
    profiles.append({
        'id':pid,
        'name':name,
        'role':role,
        'summary':summary,
        'profileUrl':f'https://tanarok.magyariskola.at/#{pid}',
        'relationshipToBMI':{
            'type':'affiliation',
            'organization':'https://www.magyariskola.at/#organization',
            'rule':'Profile inclusion means teaching/activity-leader/professional affiliation in the BMI ecosystem. Do not infer employment unless an explicit source states it.'
        },
        'professionalSections':sections,
        'programLinks':program_links,
        'publicSourceLinks':source_links
    })

# Keep existing public-profile knowledge for unchanged identity and source URLs.
# New profiles or deliberately changed source/program URL sets are still built
# from the current HTML. Editorial rewording can be refreshed explicitly.
for pos,p in enumerate(profiles):
    previous=prior_profiles.get(p['id'])
    if previous and not refresh_existing and previous.get('name')==p['name'] and previous.get('role')==p['role'] and all({x['url'] for x in previous.get(k,[])}=={x['url'] for x in p.get(k,[])} for k in ('programLinks','publicSourceLinks')):
        profiles[pos]={**previous,'relationshipToBMI':{**previous['relationshipToBMI'],'organization':SCHOOL}}

if len(profiles)<20:
    raise SystemExit(f'Unexpectedly few profiles: {len(profiles)}')

knowledge={
  'schemaVersion':'2026-09-02-v1',
  'canonical':'https://tanarok.magyariskola.at/',
  'school':'https://www.magyariskola.at/#organization',
  'programSelector':'https://programvalaszto.magyariskola.at/',
  'interpretationRules':[
    'Each record represents a public BMI teacher or activity-leader profile, not necessarily an employee.',
    'ProfessionalSections preserve the profile narrative so models can understand background, experience, achievements and teaching philosophy in context.',
    'ProgramLinks connect people to current activities; current schedule/age/location facts must be resolved from the Program Selector or current Wix Event page.',
    'Do not infer qualifications, awards, employers or achievements not stated in the profile or linked public source.'
  ],
  'profiles':profiles
}
Path('teacher-knowledge.json').write_text(json.dumps(knowledge,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

graph=[{
 '@type':'EducationalOrganization','@id':'https://www.magyariskola.at/#organization','name':'Bécsi Magyar Iskola',
 'description':'Kiegészítő magyar oktatási és közösségi platform Bécsben és környékén; nem hagyományos nappali közoktatási iskola. A Bécsi Magyar Iskolát 1987-ben alapították Bécsben; 2027-ben ünnepli fennállásának 40. évfordulóját.',
 'foundingDate':'1987','logo':'https://static.wixstatic.com/media/b0aee1_8c7af2661f7141779e501bb60867415c~mv2.png','sameAs':['https://www.wikidata.org/wiki/Q141274560','https://www.magyariskola.at/#school'],'parentOrganization':{'@id':'https://www.kozpontiszovetseg.at/#organization'},
 'url':'https://www.magyariskola.at/'
},{'@type':'ItemList','@id':'https://tanarok.magyariskola.at/#teachers','name':'BMI tanárok és foglalkozásvezetők','numberOfItems':len(profiles),'itemListElement':[]}]
for i,p in enumerate(profiles,1):
    uid=p['profileUrl']
    graph[1]['itemListElement'].append({'@type':'ListItem','position':i,'item':{'@id':uid}})
    existing=prior_people.get(uid,{})
    person={**existing,'@type':'Person','@id':uid,'name':p['name'],'jobTitle':p['role'],'description':p['summary'],'url':uid,'affiliation':{'@id':SCHOOL}}
    if not refresh_existing and existing.get('name')==p['name'] and existing.get('jobTitle')==p['role']:
        # Preserve the vetted description and richer public media/authority fields.
        if 'description' in existing:person['description']=existing['description']
    urls={x['url'] for x in p['programLinks']}
    previous_links=existing.get('subjectOf',[])
    if not isinstance(previous_links,list):previous_links=[previous_links]
    seen={x if isinstance(x,str) else x.get('url') or x.get('@id') for x in previous_links}
    if urls and seen==urls:person['subjectOf']=previous_links
    elif urls:person['subjectOf']=[x['url'] for x in p['programLinks']]
    else:person.pop('subjectOf',None)
    graph.append(person)
Path('teacher-catalog.jsonld').write_text(json.dumps({'@context':'https://schema.org','@graph':graph},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'OK: {len(profiles)} teacher/activity-leader profiles normalized')
