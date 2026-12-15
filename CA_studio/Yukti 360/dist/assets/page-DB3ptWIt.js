import{r as j,j as l}from"./react-vendor-BGiOWQMU.js";import{P as Tt}from"./PageHeader-CjbKUdZH.js";import{w as St,t as y,A as jt}from"./index-fZ1pzN4o.js";import{u as Nt}from"./useCompany-DFBAd8Zr.js";import{u as kt}from"./useTaxpayerSession-CfVI_Vbb.js";import{s as I}from"./client-DLCx9sPq.js";import"./CompanyContext-Wh89Mi_X.js";import"./masterCOA-ikRTSYUq.js";import"./initEntity-D-HoJgiO.js";import"./store-BHi7sP2u.js";import"./session-eF4V9efJ.js";const ft="gst_ledgers",e=t=>t==null||t===""?"0.00":Number(t).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}),i=t=>t?`Tax ${e(t.tx)} | Interest ${e(t.intr)} | Fee ${e(t.fee)} | Penalty ${e(t.pen)} | Other ${e(t.oth)}`:"",c=t=>t?t.tot:0,L=t=>{if(!t)return 0;const r=String(t).match(/(\d{2})\/(\d{2})\/(\d{4})/);return r?+(r[3]+r[2]+r[1]):0},z=t=>{if(!t)return"";const r=new Date(t);return r.toLocaleDateString("en-IN")+" "+r.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})},U=["January","February","March","April","May","June","July","August","September","October","November","December"],J=t=>`<thead>
    <tr>${t.map(r=>`<th rowspan="2">${r}</th>`).join("")}
      <th colspan="5">Amount (₹)</th><th colspan="5">Closing Balance (₹)</th></tr>
    <tr>${"<th>CGST</th><th>SGST</th><th>IGST</th><th>CESS</th><th>Total</th>".repeat(2)}</tr>
  </thead>`,V=t=>`<span class="badge ${String(t).toLowerCase()==="dr"?"dr":"cr"}">${t||""}</span>`;function Dt(t){if(!t||!t.rows.length&&!t.op_bal)return'<div class="empty">No data — click Update to pull from the portal.</div>';const r=[...t.rows].sort((a,o)=>L(a.dpt_dt)-L(o.dpt_dt)||String(a.dpt_time||"").localeCompare(String(o.dpt_time||"")));let s='<table class="ledger">'+J(["Date of Deposit / Debit","Reference No.","Tax Period","Description","Type"])+"<tbody>";t.op_bal&&(s+=`<tr class="balrowline"><td colspan="5">Opening Balance</td><td class="num" colspan="5"></td>
      <td class="num" title="${i(t.op_bal.cgstbal)}">${e(c(t.op_bal.cgstbal))}</td>
      <td class="num" title="${i(t.op_bal.sgstbal)}">${e(c(t.op_bal.sgstbal))}</td>
      <td class="num" title="${i(t.op_bal.igstbal)}">${e(c(t.op_bal.igstbal))}</td>
      <td class="num" title="${i(t.op_bal.cessbal)}">${e(c(t.op_bal.cessbal))}</td>
      <td class="num">${e(t.op_bal.tot_rng_bal)}</td></tr>`);for(const a of r)s+=`<tr>
      <td class="ctr">${a.dpt_dt||a.rpt_dt||""}${a.dpt_time?`<span class="time">${a.dpt_time}</span>`:""}</td>
      <td class="ctr">${a.refNo||""}</td><td class="ctr">${a.ret_period||"-"}</td>
      <td class="desc">${a.desc||""}</td><td class="ctr">${V(a.tr_typ)}</td>
      <td class="num" title="${i(a.cgst)}">${e(c(a.cgst))}</td>
      <td class="num" title="${i(a.sgst)}">${e(c(a.sgst))}</td>
      <td class="num" title="${i(a.igst)}">${e(c(a.igst))}</td>
      <td class="num" title="${i(a.cess)}">${e(c(a.cess))}</td>
      <td class="num">${e(a.tot_tr_amt)}</td>
      <td class="num" title="${i(a.cgstbal)}">${e(c(a.cgstbal))}</td>
      <td class="num" title="${i(a.sgstbal)}">${e(c(a.sgstbal))}</td>
      <td class="num" title="${i(a.igstbal)}">${e(c(a.igstbal))}</td>
      <td class="num" title="${i(a.cessbal)}">${e(c(a.cessbal))}</td>
      <td class="num">${e(a.tot_rng_bal)}</td></tr>`;return t.cl_bal&&(s+=`<tr class="balrowline"><td colspan="5">Closing Balance</td><td class="num" colspan="5"></td>
      <td class="num" title="${i(t.cl_bal.cgstbal)}">${e(c(t.cl_bal.cgstbal))}</td>
      <td class="num" title="${i(t.cl_bal.sgstbal)}">${e(c(t.cl_bal.sgstbal))}</td>
      <td class="num" title="${i(t.cl_bal.igstbal)}">${e(c(t.cl_bal.igstbal))}</td>
      <td class="num" title="${i(t.cl_bal.cessbal)}">${e(c(t.cl_bal.cessbal))}</td>
      <td class="num">${e(t.cl_bal.tot_rng_bal)}</td></tr>`),s+"</tbody></table>"}function Ct(t){if(!t||!t.rows.length&&!t.op_bal)return'<div class="empty">No data — click Update to pull from the portal.</div>';const r=[...t.rows].sort((a,o)=>L(a.dt)-L(o.dt));let s='<table class="ledger">'+J(["Date","Reference No.","Tax Period","Description","Type"])+"<tbody>";t.op_bal&&(s+=`<tr class="balrowline"><td colspan="5">Opening Balance</td><td class="num" colspan="5"></td>
      <td class="num">${e(t.op_bal.cgstTaxBal)}</td><td class="num">${e(t.op_bal.sgstTaxBal)}</td>
      <td class="num">${e(t.op_bal.igstTaxBal)}</td><td class="num">${e(t.op_bal.cessTaxBal)}</td>
      <td class="num">${e(t.op_bal.tot_rng_bal)}</td></tr>`);for(const a of r)s+=`<tr>
      <td class="ctr">${a.dt||""}</td><td class="ctr">${a.ref_no||""}</td><td class="ctr">${a.ret_period||"-"}</td>
      <td class="desc">${a.desc||""}</td><td class="ctr">${V(a.tr_typ)}</td>
      <td class="num">${e(a.cgstTaxAmt)}</td><td class="num">${e(a.sgstTaxAmt)}</td>
      <td class="num">${e(a.igstTaxAmt)}</td><td class="num">${e(a.cessTaxAmt)}</td>
      <td class="num">${e(a.tot_tr_amt)}</td>
      <td class="num">${e(a.cgstTaxBal)}</td><td class="num">${e(a.sgstTaxBal)}</td>
      <td class="num">${e(a.igstTaxBal)}</td><td class="num">${e(a.cessTaxBal)}</td>
      <td class="num">${e(a.tot_rng_bal)}</td></tr>`;return t.cl_bal&&(s+=`<tr class="balrowline"><td colspan="5">Closing Balance</td><td class="num" colspan="5"></td>
      <td class="num">${e(t.cl_bal.cgstTaxBal)}</td><td class="num">${e(t.cl_bal.sgstTaxBal)}</td>
      <td class="num">${e(t.cl_bal.igstTaxBal)}</td><td class="num">${e(t.cl_bal.cessTaxBal)}</td>
      <td class="num">${e(t.cl_bal.tot_rng_bal)}</td></tr>`),s+"</tbody></table>"}function Ft(t){const r=Object.keys((t==null?void 0:t.months)||{}).sort();if(!r.length)return'<div class="empty">No data — click Update to pull from the portal.</div>';let s='<table class="ledger">'+J(["Date","Reference No.","Description","Type","Discharge"])+"<tbody>";for(const a of r){const[o,u]=a.split("-"),f=t.months[a],n=f&&f.data&&f.data.data,C=n&&n.error;if(s+=`<tr class="mhead"><td colspan="15">Return Period ${u}${o} — ${U[+u-1]} ${o}</td></tr>`,C||!n||!n.tr||!n.tr.length){s+='<tr><td colspan="15" class="ctr" style="color:var(--l-muted)">No records</td></tr>';continue}for(const d of n.tr)s+=`<tr>
        <td class="ctr">${d.dt||""}</td><td class="ctr">${d.ref_no||""}</td>
        <td class="desc">${d.desc||""}</td><td class="ctr">${V(d.tr_typ)}</td><td class="ctr">${d.dschrg_typ||"-"}</td>
        <td class="num" title="${i(d.cgst)}">${e(c(d.cgst))}</td>
        <td class="num" title="${i(d.sgst)}">${e(c(d.sgst))}</td>
        <td class="num" title="${i(d.igst)}">${e(c(d.igst))}</td>
        <td class="num" title="${i(d.cess)}">${e(c(d.cess))}</td>
        <td class="num">${e(d.tot_tr_amt)}</td>
        <td class="num" title="${i(d.cgstbal)}">${e(c(d.cgstbal))}</td>
        <td class="num" title="${i(d.sgstbal)}">${e(c(d.sgstbal))}</td>
        <td class="num" title="${i(d.igstbal)}">${e(c(d.igstbal))}</td>
        <td class="num" title="${i(d.cessbal)}">${e(c(d.cessbal))}</td>
        <td class="num">${e(d.tot_rng_bal)}</td></tr>`;n.cl_bal&&(s+=`<tr class="balrowline"><td colspan="5">Closing Balance — ${U[+u-1]} ${o}</td><td class="num" colspan="5"></td>
        <td class="num" title="${i(n.cl_bal.cgstbal)}">${e(c(n.cl_bal.cgstbal))}</td>
        <td class="num" title="${i(n.cl_bal.sgstbal)}">${e(c(n.cl_bal.sgstbal))}</td>
        <td class="num" title="${i(n.cl_bal.igstbal)}">${e(c(n.cl_bal.igstbal))}</td>
        <td class="num" title="${i(n.cl_bal.cessbal)}">${e(c(n.cl_bal.cessbal))}</td>
        <td class="num">${e(n.cl_bal.tot_rng_bal)}</td></tr>`)}return s+"</tbody></table>"}function Bt(t){var n;const r=((n=t==null?void 0:t.payload)==null?void 0:n.data)&&t.payload.data.data;if(!r)return"";const s=r.cash_bal||{},a=r.itc_bal||{},o=r.itc_blck_bal||{},u=(s.cgst_tot_bal||0)+(s.sgst_tot_bal||0)+(s.igst_tot_bal||0)+(s.cess_tot_bal||0),f=(a.cgst_bal||0)+(a.sgst_bal||0)+(a.igst_bal||0)+(a.cess_bal||0);return`
  <div class="balcard">
    <div class="bhead"><span>Cash Ledger Balance</span><span class="ason">as on ${z(t.as_on)}</span></div>
    <table><tr><th></th><th>CGST</th><th>SGST</th><th>IGST</th><th>CESS</th><th>Total</th></tr>
    <tr><td class="lbl">Balance</td><td>${e(s.cgst_tot_bal)}</td><td>${e(s.sgst_tot_bal)}</td>
    <td>${e(s.igst_tot_bal)}</td><td>${e(s.cess_tot_bal)}</td><td class="tot">${e(u)}</td></tr></table>
  </div>
  <div class="balcard">
    <div class="bhead"><span>Input Tax Credit Balance</span><span class="ason">as on ${z(t.as_on)}</span></div>
    <table><tr><th></th><th>CGST</th><th>SGST</th><th>IGST</th><th>CESS</th><th>Total</th></tr>
    <tr><td class="lbl">Available</td><td>${e(a.cgst_bal)}</td><td>${e(a.sgst_bal)}</td>
    <td>${e(a.igst_bal)}</td><td>${e(a.cess_bal)}</td><td class="tot">${e(f)}</td></tr>
    <tr><td class="lbl">Blocked</td><td>${e(o.cgst_blck_bal)}</td><td>${e(o.sgst_blck_bal)}</td>
    <td>${e(o.igst_blck_bal)}</td><td>${e(o.cess_blck_bal)}</td>
    <td class="tot">${e((o.cgst_blck_bal||0)+(o.sgst_blck_bal||0)+(o.igst_blck_bal||0)+(o.cess_blck_bal||0))}</td></tr></table>
  </div>`}const D=t=>String(t).padStart(2,"0"),xt=t=>`${D(t.getDate())}/${D(t.getMonth()+1)}/${t.getFullYear()}`,Et=t=>`${t.getFullYear()}-${D(t.getMonth()+1)}`,_t=t=>{const[r,s]=t.split("-");return`${U[+s-1].slice(0,3)} ${r}`},$t=t=>{const[r,s]=t.split("-").map(Number);return new Date(r,s-1,1)},R=t=>{const[r,s]=t.split("-").map(Number);return new Date(r,s,0)},It=t=>{const r=t.getFullYear();return`${t.getMonth()+1>=4?r:r-1}-04`};function Lt(t,r){const s=[];let a=new Date(t);for(;a<=r;){const o=new Date(a.getFullYear(),a.getMonth()+6,0),u=o>r?r:o;s.push({from:xt(a),to:xt(u)}),a=new Date(u.getFullYear(),u.getMonth(),u.getDate()+1)}return s}function zt(t,r,s){const a=[];let o=t.getFullYear(),u=t.getMonth()+1;const f=r.getFullYear(),n=r.getMonth()+1;for(;o<f||o===f&&u<=n;)new Date(o,u,0)<s&&a.push({y:o,m:D(u)}),u++,u>12&&(u=1,o++);return a}function Mt(){var X,Z,tt,et;const{company:t,companyId:r}=Nt(),s=(((X=t==null?void 0:t.gst_details)==null?void 0:X.gstin)||"").trim(),a=(((Z=t==null?void 0:t.gst_details)==null?void 0:Z.portalUsername)||"").trim(),o=kt(s,a),[u,f]=j.useState(0),[n,C]=j.useState(!1),d=j.useMemo(()=>new Date,[]),M=Et(d),[N,yt]=j.useState(()=>It(d)),[w,wt]=j.useState(()=>M),F=j.useMemo(()=>{var g;return!r||!s?{}:((g=St(r,ft,s))==null?void 0:g.data)??{}},[r,s,u]),K=`${N}_${w}`,_=((tt=F.ranges)==null?void 0:tt[K])??{},v=`${_t(N)} – ${_t(w)}`,A=$t(N)<=R(w),W=o.sessionStatus(),q=g=>g!=null&&g.last_updated?`${g.first_from||""} – ${g.last_to||""} · updated ${z(g.last_updated)}`:"",vt=async()=>{if(!n){if(!s){y.error("Set the company GSTIN in Company Settings first");return}if(!a){y.error("Set the GST portal username in Company Settings (GST & e-Way Bill tab) first");return}if(!A){y.error("“From” month must be on or before “To” month");return}C(!0),await o.run(async g=>{var at,st,lt,rt,ot,dt,nt;try{const x=d.toISOString(),k=[],T=p=>{var m,h,$;const b=((m=p==null?void 0:p.data)==null?void 0:m.data)??(p==null?void 0:p.data);return(b==null?void 0:b.status_cd)==="0"||b!=null&&b.error?((h=b==null?void 0:b.error)==null?void 0:h.message)||(($=b==null?void 0:b.error)==null?void 0:$.error_cd)||"error":p!=null&&p.ok?null:(p==null?void 0:p.error)||"error"},it=$t(N),ct=R(w)>d?d:R(w),S=Lt(it,ct);if(!S.length){y.message("That range is in the future.");return}const G=[],O=[];let Y,pt,H,gt;for(let p=0;p<S.length;p++){const b=S[p],[m,h]=await Promise.all([I.ledgerCash(b.from,b.to,g),I.ledgerItc(b.from,b.to,g)]),$=(st=(at=m==null?void 0:m.data)==null?void 0:at.data)==null?void 0:st.data;T(m)?k.push(`Cash ${b.from}: ${T(m)}`):$&&(p===0&&(Y=$.op_bal),pt=$.cl_bal,G.push(...$.tr||[]));const E=((ot=(rt=(lt=h==null?void 0:h.data)==null?void 0:lt.data)==null?void 0:rt.data)==null?void 0:ot.itcLdgDtls)??((nt=(dt=h==null?void 0:h.data)==null?void 0:dt.data)==null?void 0:nt.itcLdgDtls);T(h)?k.push(`ITC ${b.from}: ${T(h)}`):E&&(p===0&&(H=E.op_bal),gt=E.cl_bal,O.push(...E.tr||[]))}const bt=S[0].from,ut=S[S.length-1].to,B={updated_at:x};(G.length||Y)&&(B.cash={rows:G,op_bal:Y,cl_bal:pt,first_from:bt,last_to:ut,last_updated:x}),(O.length||H)&&(B.itc={rows:O,op_bal:H,cl_bal:gt,first_from:bt,last_to:ut,last_updated:x});const mt={};for(const{y:p,m:b}of zt(it,ct,d)){const m=await I.ledgerTax(String(p),b,g);m.ok&&(mt[`${p}-${b}`]=m.data)}B.liability={months:mt,last_updated:x};const P=await I.ledgerBalance(String(d.getFullYear()),D(d.getMonth()+1),g),ht={...F,ranges:{...F.ranges||{},[K]:B}};T(P)?k.push(`Balance: ${T(P)}`):ht.balance={payload:P.data,as_on:x},jt(r,ft,s,ht),f(p=>p+1),k.length?y.warning(`${v} updated with notes: ${k.join(" · ")}`,{duration:8e3}):y.success(`${v} ledgers downloaded`)}catch(x){y.error((x==null?void 0:x.message)||"Download failed")}}),C(!1)}},Q=!!_.updated_at;return l.jsxs("div",{className:"ledgers-root",children:[l.jsx("style",{children:At}),l.jsxs("div",{className:"l-topbar",children:[l.jsxs("div",{children:[l.jsx("h1",{children:"Electronic Ledgers"}),l.jsx("div",{className:"l-gstin",children:s?`GSTIN ${s}`:"No GSTIN set"})]}),l.jsxs("div",{className:"l-tright",children:[l.jsxs("label",{className:"l-range",children:["From",l.jsx("input",{type:"month",value:N,max:M,onChange:g=>yt(g.target.value),disabled:n})]}),l.jsxs("label",{className:"l-range",children:["To",l.jsx("input",{type:"month",value:w,max:M,onChange:g=>wt(g.target.value),disabled:n})]}),l.jsxs("span",{className:"l-conn",children:[l.jsx("span",{className:`l-dot${W.state==="active"?" on":""}`}),W.label]}),l.jsx("button",{className:"l-update",onClick:vt,disabled:n||!A,children:n?"Downloading…":Q?"Re-download":"Download"})]})]}),o.phase==="otp"&&l.jsxs("div",{className:"l-otp",children:[l.jsx("span",{children:"Enter the OTP sent to the taxpayer’s registered mobile / email:"}),l.jsx("input",{value:o.otp,onChange:g=>o.setOtp(g.target.value),placeholder:"OTP",inputMode:"numeric",maxLength:6,onKeyDown:g=>{g.key==="Enter"&&o.verify()}}),l.jsx("button",{onClick:()=>o.verify(),children:"Verify"}),l.jsx("button",{className:"ghost",onClick:()=>o.cancel(),children:"Cancel"})]}),A?!Q&&!n&&l.jsxs("div",{className:"l-hint",children:["No data cached for ",v," yet — click ",l.jsx("b",{children:"Download"})," to pull it from the portal (cached after, no repeat download)."]}):l.jsx("div",{className:"l-hint",children:"“From” month must be on or before “To” month."}),l.jsx("div",{className:"l-balrow",dangerouslySetInnerHTML:{__html:Bt(F.balance)}}),l.jsx("div",{className:"l-screen",children:l.jsxs("div",{className:"l-panel",children:[l.jsxs("div",{className:"l-phead",children:[l.jsxs("h2",{children:["Electronic Cash Ledger · ",v]}),l.jsx("div",{className:"l-metatxt",children:q(_.cash)})]}),l.jsx("div",{className:"l-tablewrap",dangerouslySetInnerHTML:{__html:Dt(_.cash)}})]})}),l.jsx("div",{className:"l-screen",children:l.jsxs("div",{className:"l-panel",children:[l.jsxs("div",{className:"l-phead",children:[l.jsxs("h2",{children:["Electronic Credit Ledger (ITC) · ",v]}),l.jsx("div",{className:"l-metatxt",children:q(_.itc)})]}),l.jsx("div",{className:"l-tablewrap",dangerouslySetInnerHTML:{__html:Ct(_.itc)}})]})}),l.jsx("div",{className:"l-screen",children:l.jsxs("div",{className:"l-panel",children:[l.jsxs("div",{className:"l-phead",children:[l.jsxs("h2",{children:["Electronic Liability Register · ",v]}),l.jsx("div",{className:"l-metatxt",children:(et=_.liability)!=null&&et.last_updated?`updated ${z(_.liability.last_updated)}`:""})]}),l.jsx("div",{className:"l-tablewrap",dangerouslySetInnerHTML:{__html:Ft(_.liability)}})]})})]})}const At=`
.ledgers-root{--l-blue:#17457F;--l-blue-deep:#0F3162;--l-blue-mid:#2A5C9C;--l-blue-pale:#DFEAF9;--l-blue-line:#D4E2F0;--l-ink:#14191F;--l-muted:#4C5A6A;--l-green:#2F7D5A;--l-red:#B23B33;color:var(--l-ink);font:14px/1.5 'Mulish',ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.ledgers-root *{box-sizing:border-box}
.ledgers-root .l-topbar{background:linear-gradient(180deg,var(--l-blue-deep),var(--l-blue));color:#fff;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 20px;border-radius:12px;box-shadow:0 2px 10px rgba(8,59,111,.2)}
.ledgers-root .l-topbar h1{font-size:16px;margin:0;font-weight:600;letter-spacing:.045em;font-family:'Oswald',ui-sans-serif,system-ui,sans-serif;text-transform:uppercase}
.ledgers-root .l-gstin{font-size:12px;opacity:.85;margin-top:1px;letter-spacing:.5px}
.ledgers-root .l-tright{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.ledgers-root .l-range{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:#fff;opacity:.95}
.ledgers-root .l-range input{border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.14);color:#fff;border-radius:7px;padding:5px 8px;font-size:12.5px}
.ledgers-root .l-range input::-webkit-calendar-picker-indicator{filter:invert(1)}
.ledgers-root .l-hint{margin-top:10px;background:#F8E9D6;border:1px solid #F0D4AE;color:#8A530F;border-radius:10px;padding:10px 14px;font-size:12.5px}
.ledgers-root .l-conn{display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:6px 14px;font-size:12.5px}
.ledgers-root .l-dot{width:9px;height:9px;border-radius:50%;background:#B26B15;box-shadow:0 0 0 3px rgba(178,107,21,.25)}
.ledgers-root .l-dot.on{background:#2F7D5A;box-shadow:0 0 0 3px rgba(47,125,90,.3)}
.ledgers-root .l-update{background:#fff;color:var(--l-blue);border:none;border-radius:8px;padding:8px 20px;font-size:13.5px;font-weight:650;cursor:pointer;letter-spacing:.3px}
.ledgers-root .l-update:hover{background:var(--l-blue-pale)}
.ledgers-root .l-update:disabled{opacity:.5;cursor:not-allowed}
.ledgers-root .l-otp{margin-top:10px;background:var(--l-blue-pale);border:1px solid var(--l-blue-line);border-radius:10px;padding:10px 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px}
.ledgers-root .l-otp input{border:1px solid var(--l-blue-line);border-radius:7px;padding:7px 10px;width:120px;letter-spacing:2px;text-align:center}
.ledgers-root .l-otp button{background:var(--l-blue);color:#fff;border:none;border-radius:7px;padding:7px 14px;font-weight:600;cursor:pointer}
.ledgers-root .l-otp button.ghost{background:#fff;color:var(--l-muted);border:1px solid var(--l-blue-line)}
.ledgers-root .l-balrow{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:18px 0 4px}
@media(max-width:900px){.ledgers-root .l-balrow{grid-template-columns:1fr}}
.ledgers-root .balcard{border:1px solid var(--l-blue-line);border-radius:12px;overflow:hidden;background:#fff}
.ledgers-root .balcard .bhead{background:var(--l-blue);color:#fff;padding:10px 16px;font-size:13.5px;font-weight:600;font-family:'Oswald',ui-sans-serif,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;display:flex;justify-content:space-between;align-items:center}
.ledgers-root .balcard .bhead .ason{font-size:11px;font-weight:400;opacity:.85}
.ledgers-root .balcard table{width:100%;border-collapse:collapse;font-size:13px}
.ledgers-root .balcard th{background:var(--l-blue-pale);color:var(--l-blue-deep);font-weight:650;padding:7px 10px;border:1px solid var(--l-blue-line);font-size:12px}
.ledgers-root .balcard td{padding:8px 10px;border:1px solid var(--l-blue-line);text-align:right;font-variant-numeric:tabular-nums}
.ledgers-root .balcard td.lbl{text-align:left;color:var(--l-muted);font-weight:600}
.ledgers-root .balcard td.tot{font-weight:700;color:var(--l-blue-deep)}
.ledgers-root .l-screen{margin:14px 0}
.ledgers-root .l-panel{border:1px solid var(--l-blue-line);border-radius:12px;overflow:hidden;background:#fff}
.ledgers-root .l-phead{background:linear-gradient(180deg,var(--l-blue),var(--l-blue-mid));color:#fff;padding:12px 18px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
.ledgers-root .l-phead h2{margin:0;font-size:15px;font-weight:600;letter-spacing:.045em;font-family:'Oswald',ui-sans-serif,system-ui,sans-serif;text-transform:uppercase}
.ledgers-root .l-metatxt{font-size:11.5px;opacity:.9}
.ledgers-root .l-tablewrap{overflow-x:auto;background:#fff}
.ledgers-root table.ledger{border-collapse:collapse;width:100%;font-size:12.6px;min-width:1150px}
.ledgers-root table.ledger th{background:var(--l-blue-pale);color:var(--l-blue-deep);border:1px solid var(--l-blue-line);padding:7px 8px;font-weight:650;text-align:center;font-size:11.8px}
.ledgers-root table.ledger td{border:1px solid var(--l-blue-line);padding:6px 8px;vertical-align:middle;background:#fff}
.ledgers-root table.ledger tr:nth-child(even) td{background:#F5FAFE}
.ledgers-root td.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ledgers-root td.ctr{text-align:center;white-space:nowrap}
.ledgers-root td.desc{min-width:180px}
.ledgers-root .badge{display:inline-block;border-radius:5px;padding:1px 9px;font-size:11px;font-weight:700}
.ledgers-root .badge.dr{background:#F9E1DF;color:var(--l-red)}
.ledgers-root .badge.cr{background:#DCEFE7;color:var(--l-green)}
.ledgers-root tr.balrowline td{background:var(--l-blue-pale)!important;font-weight:700;color:var(--l-blue-deep)}
.ledgers-root tr.mhead td{background:var(--l-blue)!important;color:#fff;font-weight:650;font-size:12.5px;letter-spacing:.4px}
.ledgers-root .time{color:var(--l-muted);font-size:10.5px;display:block}
.ledgers-root .empty{padding:36px;text-align:center;color:var(--l-muted);font-size:13px}
`;function qt(){return l.jsxs("div",{children:[l.jsx(Tt,{title:"Electronic Ledgers",description:"Cash, Input Tax Credit (ITC) and Liability ledgers — pulled live from the GST portal using your active session. Cached once downloaded."}),l.jsx(Mt,{})]})}export{qt as default};
