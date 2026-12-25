'use strict';

// Keep media text and URLs out of innerHTML. The skin supplies static markup.
function initializePlayerSkin(root,toggleLyrics,fold) {
  const doc=root.ownerDocument;
  const byId=id=>root.getElementById(id);
  const panel=byId('panel'),art=byId('artwork');
  const backdrop=doc.createElement('canvas');
  backdrop.width=112;backdrop.height=46;backdrop.className='sleeve';
  backdrop.setAttribute('aria-hidden','true');panel.prepend(backdrop);
  // Mirror the arrow, not the numerals.
  const jump=right=>'<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+
    '<path '+(right?'transform="translate(24 0) scale(-1 1)"':'')+' stroke-width="1.85" d="M8.4 4.15h3.65A9.12 9.12 0 1 1 3.76 9.33M11.64 1.22 8.3 4.15l3.34 2.96"/>'+
    '<path stroke-width="1.68" d="m6.9 11.93 2.06-1.44v6.32M14.6 10.37c1.46 0 2.14 1.13 2.14 3.23s-.68 3.3-2.14 3.3-2.13-1.2-2.13-3.3.67-3.23 2.13-3.23Z"/></g>';
  const shapes={
    previous:'<path fill="currentColor" d="M5 5a1 1 0 0 1 2 0v14a1 1 0 0 1-2 0zm3.5 8.2a1.45 1.45 0 0 1 0-2.4l9-6.05c1-.65 2.1-.1 2.1 1.1v12.3c0 1.2-1.1 1.75-2.1 1.1z"/>',
    toggle:'<path class="go" fill="currentColor" d="M6.2 5.1c0-1.4 1.5-2.1 2.6-1.4l11 6.8a1.75 1.75 0 0 1 0 3l-11 6.8c-1.1.7-2.6 0-2.6-1.4Z"/><g class="stop" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.6"/><rect x="14" y="4" width="5" height="16" rx="1.6"/></g>',
    backward:jump(false),forward:jump(true),
    lyrics:'<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="M5.7 4.6h12.6a2.2 2.2 0 0 1 2.2 2.2v8.1a2.2 2.2 0 0 1-2.2 2.2h-7.1l-4.3 3.3v-3.3H5.7a2.2 2.2 0 0 1-2.2-2.2V6.8a2.2 2.2 0 0 1 2.2-2.2z"/><path d="M11.15 9.6c0 1.5-.65 2.5-1.95 3.1M15.75 9.6c0 1.5-.65 2.5-1.95 3.1"/></g><g fill="currentColor"><circle cx="9.9" cy="9.5" r="1.3"/><circle cx="14.5" cy="9.5" r="1.3"/></g>',
    mute:'<path fill="currentColor" d="M3 8.2h3.1l5.7-4.5c.8-.54 1.7-.17 1.7.8v15c0 1-.9 1.4-1.7.8l-5.7-4.5H3c-.73 0-1-.45-1-1.1V9.3c0-.69.27-1.1 1-1.1Z"/><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path class="sound" d="M16.5 8.5a5 5 0 0 1 0 7M19 5.9a8.61 8.61 0 0 1 0 12.2"/><path class="silent" d="m17 9.5 5 5m-5 0 5-5"/></g>',
    note:'<path d="M10 16V6l10-2v10m-10-5 10-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><g fill="currentColor"><ellipse cx="7" cy="17" rx="4" ry="3"/><ellipse cx="17" cy="15" rx="4" ry="3"/></g>'
  };
  function icon(parent,shape) {
    const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    svg.innerHTML=shapes[shape];
    parent.append(svg);
  }
  for(const button of root.querySelectorAll('button[data-action]')){
    const action=button.dataset.action;
    icon(button,action==='next'?'previous':action);
  }
  icon(panel.querySelector('.art'),'note');
  const lyrics=doc.createElement('button');
  lyrics.id='lyrics';lyrics.type='button';lyrics.hidden=true;
  lyrics.onclick=()=>toggleLyrics();
  icon(lyrics,'lyrics');
  panel.querySelector('.contents').append(lyrics);
  const cover=panel.querySelector('.art');
  panel.addEventListener('click',event=>{
    if(!root.host.hasAttribute('data-player')||event.target.closest('button,input,.controls,.volume,.seekrow'))return;
    fold();
  });
  cover.addEventListener('keydown',event=>{
    if(root.host.hasAttribute('data-player')&&['Enter',' '].includes(event.key)){
      event.preventDefault();fold();
    }
  });
  const slider=byId('volume');
  const fill=()=>slider.style.setProperty('--fill',slider.value*100+'%');
  slider.addEventListener('input',fill);

  // Blur each new cover once at low resolution. Reuse the decoded image without reading back the desktop.
  let painted='';
  function paint() {
    if(!root.host.hasAttribute('data-player')||!art.complete||!art.naturalWidth||
      !art.dataset.url||art.hidden||painted===art.dataset.url)return;
    const c=backdrop.getContext('2d',{willReadFrequently:true});
    if(!c)return;
    const s=Math.max(154/art.naturalWidth,92/art.naturalHeight);
    const w=art.naturalWidth*s,h=art.naturalHeight*s;
    c.clearRect(0,0,112,46);
    c.filter='blur(10px) saturate(155%)';
    c.drawImage(art,(112-w)*.47,(46-h)*.42,w,h);
    painted=art.dataset.url;backdrop.setAttribute('data-ready','');
  }
  art.addEventListener('load',paint);
  art.addEventListener('error',()=>backdrop.removeAttribute('data-ready'));
  return data=>{
    if(data.current?.artwork!==painted){painted='';backdrop.removeAttribute('data-ready');}
    if(!root.host.hasAttribute('data-player')){
      cover.removeAttribute('role');cover.removeAttribute('tabindex');cover.removeAttribute('aria-label');
      lyrics.hidden=true;
      return;
    }
    cover.setAttribute('role','button');cover.tabIndex=data.expanded?0:-1;
    cover.setAttribute('aria-label',data.labels?.collapse||'Collapse media player');
    const open=data.lyrics?.open===true;
    lyrics.title=open?data.labels?.hideLyrics||'Hide lyrics':data.labels?.showLyrics||'Show lyrics';
    lyrics.setAttribute('aria-label',lyrics.title);
    lyrics.setAttribute('aria-pressed',String(open));
    lyrics.toggleAttribute('data-on',open);
    lyrics.hidden=data.lyrics?.ready!==true;
    lyrics.tabIndex=data.expanded?0:-1;
    const current=data.current;
    panel.toggleAttribute('data-playing',!!current?.playing);
    panel.toggleAttribute('data-muted',!!current?.muted||current?.volume===0);
    const available=new Set(current?.capabilities||[]);
    panel.toggleAttribute('data-jump',available.has('backward')||available.has('forward'));
    if(current) {
      const source=byId('source');
      source.textContent=current.artist||current.source||data.labels?.choose||'';
      source.title=[data.labels?.choose,current.source].filter(Boolean).join(' • ');
    }
    fill();
    if(data.expanded)paint();
  };
}
module.exports=initializePlayerSkin;
