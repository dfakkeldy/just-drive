// The organizer uses the same keys, colours and type as the radio.
export const editorStyle = `
#playlistEditor{padding:0;border:1px solid var(--edge);border-radius:18px;color:var(--ink);background:var(--card);
 width:min(660px,94vw);max-width:100%;height:min(800px,92vh);height:min(800px,92dvh);max-height:100%;overflow:hidden;
 box-shadow:0 18px 80px #0009;overflow-wrap:anywhere}
#playlistEditor[open]{display:flex;flex-direction:column}
#playlistEditor::backdrop{background:#030609d9}
#playlistEditor :is(header,nav,form,.actions,.line){display:flex;align-items:center;gap:6px}
#playlistEditor header{justify-content:space-between;padding:12px 16px 6px;background:var(--plate)}
#playlistEditor h2{font:700 20px/1.25 var(--mono);margin:0;color:var(--amber-soft)}
#playlistEditor nav{padding:6px 16px 12px;background:var(--plate);border-bottom:1px solid var(--edge)}
#playlistEditor nav button{flex:1}
#playlistEditor section{overflow:auto;overscroll-behavior:contain;padding:16px;scroll-padding:8px;flex:1}
#playlistEditor h3{margin:18px 0 10px;font:700 14px/1.45 var(--mono);letter-spacing:.06em;color:var(--amber-soft)}
#playlistEditor h3:first-child{margin-top:0}
#playlistEditor p{font-size:14px;color:var(--dim);margin:8px 0 12px}
#playlistEditor [role=status]:not(:empty){padding:10px 16px;border-top:1px solid var(--edge);background:var(--glass);color:var(--amber-soft);font-size:14px}
#playlistEditor :is(button,input,select){min-height:44px;border-radius:8px;min-width:0;max-width:100%;padding:6px 10px}
#playlistEditor :is(input,select){flex:1;border:1px solid #545f6a;background:var(--dash);color:var(--ink);font:inherit;width:100%}
#playlistEditor button{min-width:44px;background:linear-gradient(var(--key-top),var(--key));border:1px solid #444d57;font:600 14px/1.3 system-ui,sans-serif;cursor:pointer}
#playlistEditor button:hover:enabled{border-color:var(--amber)}
#playlistEditor button:disabled{opacity:.54;cursor:default}
#playlistEditor button[aria-disabled=true]{color:var(--amber-soft);cursor:default}
#playlistEditor button[aria-pressed=true]{border-color:var(--amber);color:var(--amber);background:var(--glass)}
#playlistEditor button.primary{color:var(--glass);background:var(--amber);border-color:var(--amber)}
#playlistEditor button.danger{color:#ffaca1}
#playlistEditor .actions{flex-wrap:wrap;margin:10px 0}
#playlistEditor .line{padding:8px 0;border-top:1px solid var(--edge)}
#playlistEditor .line>span,#playlistEditor .line>button.entry{flex:1;min-width:0;text-align:left;font-size:15px;line-height:1.35}
#playlistEditor .line>button.entry{background:none;border-color:transparent;padding:6px 0}
#playlistEditor .line>button.entry:hover{color:var(--amber)}
#playlistEditor small{display:block;font:500 12px/1.5 var(--mono);color:var(--dim)}
#playlistEditor ol{padding-left:2em}
#playlistEditor li{padding:.3em 0}
#playlistEditor li::marker{font:500 13px var(--mono);color:var(--amber)}
@media(max-width:540px),(max-height:520px){
 #playlistEditor{border:0;border-radius:0;width:100%;height:100%;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
 #playlistEditor :is(header,nav,section){padding-inline:12px}
 #playlistEditor :is(button,input,select){padding-inline:8px}
}
@media(max-height:450px){#playlistEditor header{padding-block:3px}#playlistEditor nav{padding-block:2px 6px}}
`;
