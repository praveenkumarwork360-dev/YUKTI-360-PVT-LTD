function n(){const e=new Date,t=e.getMonth()>=3?e.getFullYear():e.getFullYear()-1;return{start:`${t}-04-01`,end:`${t+1}-03-31`,label:`FY ${t}-${(t+1).toString().slice(2)}`}}export{n as g};
