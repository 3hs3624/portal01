// Simulated Korean 2-beolsik composition through Chrome DevTools Input.imeSetComposition/insertText.
// This reproduces the browser-side composition events; it is NOT a real OS IME (Microsoft IME / macOS 한국어).
const L='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
function stages(ch){const c=ch.charCodeAt(0)-0xAC00;if(c<0||c>11171)return null;const l=Math.floor(c/588),v=Math.floor(c%588/28),t=c%28;const s=[L[l],String.fromCharCode(0xAC00+l*588+v*28)];if(t)s.push(ch);return s}
// commit:false leaves only the LAST syllable composing (earlier syllables are committed as a real IME does).
async function compose(cdp,text,{commit=true}={}){
 const chars=[...text];
 for(const [i,ch] of chars.entries()){const st=stages(ch);
  if(!st){await cdp.send('Input.insertText',{text:ch});continue}
  for(const s of st)await cdp.send('Input.imeSetComposition',{text:s,selectionStart:1,selectionEnd:1});
  if(commit||i<chars.length-1)await cdp.send('Input.insertText',{text:ch});
 }
}
module.exports={compose,stages};
