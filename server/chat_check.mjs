const base = "http://localhost:5000";
const email = "livefan@example.com", password = "secret123";
let r = await fetch(`${base}/api/auth/login`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({email,password}) });
if (!r.ok) r = await fetch(`${base}/api/auth/signup`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({name:"livefan",email,password}) });
const { token } = await r.json();
const h = { "Content-Type":"application/json", Authorization:`Bearer ${token}` };

const ok = await fetch(`${base}/api/matches/demo/chat`, { method:"POST", headers:h, body:JSON.stringify({text:"great over"}) });
const bad = await fetch(`${base}/api/matches/demo/chat`, { method:"POST", headers:h, body:JSON.stringify({text:"you idiot"}) });
const codes = [];
for (let i=1;i<=6;i++) {
  const res = await fetch(`${base}/api/matches/demo/chat`, { method:"POST", headers:h, body:JSON.stringify({text:`burst ${i}`}) });
  codes.push(res.status);
}
console.log("NORMAL:", ok.status, "BLOCK:", bad.status, "BURST:", codes.join(","));
