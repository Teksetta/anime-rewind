// Storage: one small layer over the browser's localStorage.
// To move to a server later, keep get/set/clear and change what is inside them.
export const store={
  k:'animeRewind.',   /* kept through the Ramen Rewind rename so saved lists, Seen and settings carry over */
  get(n,f=null){try{const v=localStorage.getItem(this.k+n);return v==null?f:JSON.parse(v)}catch(e){return f}},
  set(n,v){try{localStorage.setItem(this.k+n,JSON.stringify(v))}catch(e){}},
  clear(){try{Object.keys(localStorage).filter(x=>x.startsWith(this.k)).forEach(x=>localStorage.removeItem(x))}catch(e){}}
};
