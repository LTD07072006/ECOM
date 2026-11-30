import json,re
from pathlib import Path

def parse(fn):
 s=Path('src/lib/i18n/'+fn).read_text(encoding='utf8')
 pat=re.compile(r'^\s*"([^"]+)":\s*',re.M); out=[]
 for m in pat.finditer(s):
  i=m.end()
  while i<len(s) and s[i].isspace(): i+=1
  if s[i]!='"': continue
  j=i+1
  while j<len(s):
   if s[j]=='"' and s[j-1]!=chr(92): break
   j+=1
  out.append((m.group(1),json.loads(s[i:j+1])))
 return out
E=parse('en.ts');K=parse('ko.ts');ko=dict(K)
T=re.compile(r'\{[^{}]+\}|https?://[^\s<>()]+|\b[A-Z]{1,}[A-Z0-9_./-]*\d[A-Z0-9_./-]*\b|\b\d[\d.,:/-]*\b|\b(?:km²|m³/day|m²|MVA|kWh|km|ha|MW|VND|USD|MWh|JSON|CSV|PDF|HTTPS|HttpOnly|PostGIS|ST_DWithin|WGS 84)\b')
bad=[]
for k,v in E:
 a=T.findall(v);b=T.findall(ko[k])
 if sorted(a)!=sorted(b): bad.append((k,a,b))
print('contract token errors',len(bad))
for x in bad[:30]: print(x)
