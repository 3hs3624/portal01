#!/usr/bin/env python3
"""Compare vendored browser libraries with their pinned npm packages and fail on known vulnerabilities.

Needs npm and registry access, so it runs in its own workflow (weekly and when vendored files change), not in the offline regression suites.
"""
from pathlib import Path
import hashlib,json,shutil,subprocess,sys,tempfile
ROOT=Path(__file__).resolve().parents[1]
FILES={
 'dompurify/dist/purify.min.js':'apps/markdown/vendor/purify.min.js',
 'mermaid/dist/mermaid.min.js':'apps/markdown/vendor/mermaid.min.js',
 'katex/dist/katex.min.js':'apps/markdown/vendor/katex.min.js',
 'echarts/dist/echarts.min.js':'apps/insight/vendor/echarts.min.js',
 'jspdf/dist/jspdf.umd.min.js':'apps/insight/vendor/jspdf.umd.min.js',
 'exceljs/dist/exceljs.min.js':'apps/projects/vendor/exceljs.min.js',
}
# Package -> why its advisories do not apply to the served file. Review when ExcelJS is upgraded.
ACCEPTED={
 'unzipper':'Node-only ExcelJS streaming reader; not part of exceljs.min.js',
 'uuid':'ExcelJS only creates v4 IDs without a caller-supplied buffer',
 'exceljs':'Reported only through unzipper and uuid',
}
BLOCKING={'moderate','high','critical'}

def blocking(audit):
 """Vulnerabilities at moderate or above that are not accepted. An accepted package with its own advisory still blocks."""
 found=[]
 for name,item in sorted(audit.get('vulnerabilities',{}).items()):
  own=[v['title'] for v in item['via'] if isinstance(v,dict)]
  if item['severity'] not in BLOCKING or (name in ACCEPTED and (name!='exceljs' or not own)):continue
  found.append((name,item['severity'],own or item['via']))
 return found

def main():
 npm=shutil.which('npm')
 if not npm:raise SystemExit('npm is required')
 with tempfile.TemporaryDirectory() as tmp:
  for name in ['package.json','package-lock.json']:shutil.copy(ROOT/'ci/vendor'/name,tmp)
  subprocess.run([npm,'ci','--ignore-scripts','--no-audit','--no-fund','--silent'],cwd=tmp,check=True)
  digest=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
  changed=[served for package,served in FILES.items() if digest(Path(tmp)/'node_modules'/package)!=digest(ROOT/served)]
  result=subprocess.run([npm,'audit','--json'],cwd=tmp,capture_output=True,text=True);audit=json.loads(result.stdout)
 if 'vulnerabilities' not in audit:raise SystemExit('npm audit did not return a report: '+result.stdout[:500])
 for path in changed:print('DIFFERENT from the pinned package: '+path)
 found=blocking(audit)
 for name,severity,titles in found:print(f'VULNERABLE {name} ({severity}): '+'; '.join(titles))
 for name,item in audit['vulnerabilities'].items():
  if name not in {f[0] for f in found}:print(f"NOTE {name} ({item['severity']}): "+ACCEPTED.get(name,'below the blocking level'))
 if changed or found:return 1
 print(f'PASS {len(FILES)} vendored files match their pinned packages; no blocking advisories');return 0
if __name__=='__main__':sys.exit(main())
