import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, addDoc, getDocs, query, where, orderBy, serverTimestamp, runTransaction, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

// 1. Replace these values with your Firebase project's web-app config.
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAlLEWf46Y08x-U_zcD6U22xO8gF23xJq4",
  authDomain: "reactboost-6a256.firebaseapp.com",
  projectId: "reactboost-6a256",
  storageBucket: "reactboost-6a256.firebasestorage.app",
  messagingSenderId: "535840542117",
  appId: "1:535840542117:web:17d13eed20e4f28462ac4c",
  measurementId: "G-VVBH1MP3SX"
};
const configured = !firebaseConfig.apiKey.startsWith("PASTE_");
let app, auth, db;
const $ = id => document.getElementById(id);
let signupMode = false, currentUser = null, isOwner = false, profile = null;
const tasks = [
  {id:"feedback",title:"Helpful creator feedback",description:"Submit a thoughtful review of a public creator post. Do not ask for likes or reactions.",reward:10},
  {id:"idea",title:"Share an original content idea",description:"Write a useful, original post idea for another community member.",reward:15},
  {id:"challenge",title:"Join a creative challenge",description:"Submit your entry to the weekly creator challenge.",reward:20}
];
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2800)}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function showAuthMessage(msg){$("authMessage").textContent=msg}
function setAuthMode(signup){signupMode=signup;$("showLogin").classList.toggle("selected",!signup);$("showSignup").classList.toggle("selected",signup);$("nameWrap").classList.toggle("hidden",!signup);$("authSubmit").textContent=signup?"Create account":"Log in";$("password").autocomplete=signup?"new-password":"current-password";showAuthMessage("")}
$("showLogin").onclick=()=>setAuthMode(false);$("showSignup").onclick=()=>setAuthMode(true);
$("authForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!configured){showAuthMessage("Add your Firebase web config in public/app.js first.");return}
 const email=$("email").value.trim(),password=$("password").value;
 try{
  $("authSubmit").disabled=true;
  if(signupMode){
   const name=$("displayName").value.trim();if(!name)throw Error("Enter a display name.");
   const cred=await createUserWithEmailAndPassword(auth,email,password);
   await updateProfile(cred.user,{displayName:name});
   await setDoc(doc(db,"users",cred.user.uid),{uid:cred.user.uid,email:cred.user.email,displayName:name,role:"member",coinBalance:100,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
   await setDoc(doc(db,"wallets",cred.user.uid),{balance:100,updatedAt:serverTimestamp()});
   showAuthMessage("Account created. You received 100 starter coins.");
  }else await signInWithEmailAndPassword(auth,email,password);
 }catch(err){showAuthMessage(err.message||"Unable to continue.")}
 finally{$("authSubmit").disabled=false}
});
$("logout").onclick=()=>signOut(auth);
function renderTasks(){
 $("taskList").innerHTML=tasks.map(t=>`<article class="item"><div class="itemTop"><b>${esc(t.title)}</b><span class="cost">+${t.reward} coins</span></div><p>${esc(t.description)}</p><button data-task="${t.id}">Submit for review</button></article>`).join("");
 $("taskList").querySelectorAll("[data-task]").forEach(b=>b.onclick=async()=>{
  const t=tasks.find(x=>x.id===b.dataset.task);const proof=prompt("Briefly describe what you completed. Do not enter passwords or private account details.");if(!proof||proof.trim().length<8)return toast("Please provide a little more detail.");
  try{await addDoc(collection(db,"requests"),{uid:currentUser.uid,email:currentUser.email,displayName:currentUser.displayName||profile.displayName,taskId:t.id,title:t.title,description:proof.trim(),reward:t.reward,status:"pending",createdAt:serverTimestamp()});toast("Submitted for owner review.");}catch(e){toast(e.message)}
 });
}
async function loadServices(){
 const snap=await getDocs(query(collection(db,"services"),where("active","==",true)));
 $("serviceList").innerHTML=snap.empty?'<div class="item">No rewards are listed yet.</div>':snap.docs.map(d=>{const s=d.data();return `<article class="item"><div class="itemTop"><b>${esc(s.title)}</b><span class="cost">${s.cost} coins</span></div><p>${esc(s.description)}</p><button data-redeem="${d.id}">Request reward</button></article>`}).join("");
 $("serviceList").querySelectorAll("[data-redeem]").forEach(b=>b.onclick=()=>placeOrder(b.dataset.redeem));
}
async function placeOrder(serviceId){
 try{const ref=doc(db,"services",serviceId),s=await getDoc(ref);if(!s.exists())return toast("Reward no longer available.");const data=s.data();
 await runTransaction(db,async tx=>{const wref=doc(db,"wallets",currentUser.uid),w=await tx.get(wref);if(!w.exists()||w.data().balance<data.cost)throw Error("Not enough coins.");tx.update(wref,{balance:w.data().balance-data.cost,updatedAt:serverTimestamp()});const oref=doc(collection(db,"orders"));tx.set(oref,{uid:currentUser.uid,serviceId,title:data.title,cost:data.cost,status:"pending",createdAt:serverTimestamp()});});
 toast("Reward request placed.");await refreshBalance();
 }catch(e){toast(e.message)}
}
async function refreshBalance(){
 if(isOwner){$("balance").textContent="∞";$("balanceHint").textContent="Owner account · unlimited coin privileges";return}
 const w=await getDoc(doc(db,"wallets",currentUser.uid));$("balance").textContent=w.exists()?Number(w.data().balance||0).toLocaleString():"0";
}
async function loadHistory(){
 const req=await getDocs(query(collection(db,"requests"),where("uid","==",currentUser.uid)));
 const ord=await getDocs(query(collection(db,"orders"),where("uid","==",currentUser.uid)));
 const rows=[...req.docs.map(d=>({kind:"Activity",...d.data()})),...ord.docs.map(d=>({kind:"Reward",...d.data()}))];
 $("myHistory").innerHTML=rows.length?rows.map(x=>`<div class="item"><div class="itemTop"><b>${esc(x.title||x.kind)}</b><span class="status">${esc(x.status)}</span></div><p>${esc(x.kind)} · ${x.reward||x.cost||0} coins</p></div>`).join(""):'<div class="item">No activity yet.</div>';
}
async function loadAdmin(){
 const [users,requests]=await Promise.all([getDocs(collection(db,"users")),getDocs(query(collection(db,"requests"),where("status","==","pending")))]);
 $("userCount").textContent=users.size;$("pendingCount").textContent=requests.size;
 $("requestList").innerHTML=requests.empty?'<div class="item">No pending requests.</div>':requests.docs.map(d=>{const x=d.data();return `<div class="item"><div class="itemTop"><b>${esc(x.title)}</b><span class="cost">+${x.reward} coins</span></div><p>${esc(x.displayName)} · ${esc(x.email)}<br>${esc(x.description)}</p><div class="actions"><button data-approve="${d.id}">Approve & award</button><button class="ghost" data-reject="${d.id}">Reject</button></div></div>`}).join("");
 $("requestList").querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>reviewRequest(b.dataset.approve,true));
 $("requestList").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>reviewRequest(b.dataset.reject,false));
 $("memberList").innerHTML=users.docs.map(d=>{const u=d.data();return `<div class="item memberRow"><div><b>${esc(u.displayName||"Member")}</b><p>${esc(u.email||"")}</p></div><div><input type="number" min="0" max="1000000" placeholder="Coins" id="coins-${d.id}"><button data-adjust="${d.id}">Set</button></div></div>`}).join("");
 $("memberList").querySelectorAll("[data-adjust]").forEach(b=>b.onclick=()=>adjustCoins(b.dataset.adjust));
 const services=await getDocs(collection(db,"services"));
 $("adminServiceList").innerHTML=services.empty?'<div class="item">No rewards yet.</div>':services.docs.map(d=>{const s=d.data();return `<div class="item itemTop"><div><b>${esc(s.title)}</b><p>${s.cost} coins · ${s.active?"Active":"Inactive"}</p></div><button data-toggle="${d.id}" data-active="${s.active}">${s.active?"Disable":"Enable"}</button></div>`}).join("");
 $("adminServiceList").querySelectorAll("[data-toggle]").forEach(b=>b.onclick=async()=>{await updateDoc(doc(db,"services",b.dataset.toggle),{active:b.dataset.active!=="true"});await loadAdmin();await loadServices()});
}
async function reviewRequest(id,approve){
 try{await runTransaction(db,async tx=>{const rref=doc(db,"requests",id),r=await tx.get(rref);if(!r.exists()||r.data().status!=="pending")throw Error("Request already reviewed.");if(approve){const wref=doc(db,"wallets",r.data().uid),w=await tx.get(wref);if(!w.exists())throw Error("Member wallet not found.");tx.update(wref,{balance:(w.data().balance||0)+r.data().reward,updatedAt:serverTimestamp()});}tx.update(rref,{status:approve?"approved":"rejected",reviewedAt:serverTimestamp(),reviewedBy:currentUser.uid});});toast(approve?"Approved and coins awarded.":"Request rejected.");await loadAdmin();}catch(e){toast(e.message)}
}
async function adjustCoins(uid){
 const value=Number($("coins-"+uid).value);if(!Number.isInteger(value)||value<0||value>1000000)return toast("Enter a whole number from 0 to 1,000,000.");
 try{await updateDoc(doc(db,"wallets",uid),{balance:value,updatedAt:serverTimestamp()});toast("Member balance updated.");}catch(e){toast(e.message)}
}
$("newService").addEventListener("submit",async e=>{e.preventDefault();try{await addDoc(collection(db,"services"),{title:$("serviceTitle").value.trim(),description:$("serviceDesc").value.trim(),cost:Number($("serviceCost").value),active:true,createdAt:serverTimestamp()});e.target.reset();await loadAdmin();await loadServices();toast("Reward listing added.");}catch(err){toast(err.message)}});
document.querySelectorAll("#memberTabs button").forEach(b=>b.onclick=()=>{document.querySelectorAll("#memberTabs button").forEach(x=>x.classList.toggle("active",x===b));["activities","rewards","history"].forEach(id=>$(id).classList.toggle("hidden",id!==b.dataset.panel))});
document.querySelectorAll(".adminTabs button").forEach(b=>b.onclick=()=>{document.querySelectorAll(".adminTabs button").forEach(x=>x.classList.toggle("active",x===b));["requests","members","catalog"].forEach(id=>$("admin"+id[0].toUpperCase()+id.slice(1)).classList.toggle("hidden",id!==b.dataset.admin))});
async function enter(user){
 currentUser=user;const snap=await getDoc(doc(db,"users",user.uid));profile=snap.exists()?snap.data():{displayName:user.displayName||"Creator"};
 const token=await user.getIdTokenResult(true);isOwner=token.claims.owner===true;
 $("authView").classList.add("hidden");$("appView").classList.remove("hidden");$("helloName").textContent=profile.displayName||"Creator";$("roleLabel").textContent=isOwner?"OWNER ACCOUNT":"MEMBER DASHBOARD";
 $("adminPanel").classList.toggle("hidden",!isOwner);$("connection").textContent="Connected";
 await refreshBalance();renderTasks();await loadServices();await loadHistory();if(isOwner)await loadAdmin();
}
if(configured){app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);$("connection").textContent="Firebase ready";onAuthStateChanged(auth,user=>{if(user)enter(user).catch(e=>toast(e.message));else{$("authView").classList.remove("hidden");$("appView").classList.add("hidden")}})}else{$("connection").textContent="Setup required"}
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));