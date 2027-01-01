p => {
  const out = [], r = p.getBoundingClientRect();
  if (p.scrollWidth > p.clientWidth + 1) out.push('horizontal overflow');
  const rows = [...p.querySelectorAll('input,button,select,summary')].filter(e => e.checkVisibility());
  for (const [i,e] of rows.entries()) {
      const a = e.getBoundingClientRect();
      if (a.left < r.left-1 || a.right > r.right+1 || e.scrollWidth > e.clientWidth+3 && e.matches('summary,button'))
          out.push('clipped ' + e.outerHTML.slice(0,90));
      for (const b of rows.slice(i+1)) {
          if (e.contains(b) || b.contains(e)) continue;
          const c = b.getBoundingClientRect();
          if (Math.min(a.right,c.right)-Math.max(a.left,c.left)>1 &&
              Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top)>1)
            out.push('overlap ' + e.outerHTML.slice(0,70) + ' and ' + b.outerHTML.slice(0,70));
      }
  }
  return out;
}
