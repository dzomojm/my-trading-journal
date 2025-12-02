import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAnalytics } from "firebase/analytics";
import { 
  getAuth, 
  onAuthStateChanged, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut 
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  onSnapshot, 
  serverTimestamp, 
  query, 
  orderBy 
} from 'firebase/firestore';
import { 
  LineChart, Wallet, BookOpen, Target, Plus, Trash2, Edit2, Save, X, 
  TrendingUp, Activity, Calendar, ChevronDown, Sparkles, Brain, Loader2, 
  BarChart2, Filter, Folder, ArrowLeft, Globe, Clock, Printer, 
  FileSpreadsheet, AlertTriangle, Copy, CheckCircle, AlertCircle, XCircle, LogOut
} from 'lucide-react';

// --- Firebase Configuration ---
const defaultLocalConfig = {
  apiKey: "AIzaSyBa4B3JSfx_aL3ki1kJMvBcxLq5Bz00IrQ",
  authDomain: "mytradingjournal-f3f54.firebaseapp.com",
  projectId: "mytradingjournal-f3f54",
  storageBucket: "mytradingjournal-f3f54.firebasestorage.app",
  messagingSenderId: "1072584607970",
  appId: "1:1072584607970:web:355f00919aaab1531076bb",
  measurementId: "G-0CKZ4RX6W1"
};

const firebaseConfig = typeof __firebase_config !== 'undefined' 
  ? JSON.parse(__firebase_config) 
  : defaultLocalConfig;

const isConfigured = firebaseConfig.apiKey !== "REPLACE_WITH_YOUR_API_KEY";

const app = isConfigured ? initializeApp(firebaseConfig) : null;
const auth = isConfigured ? getAuth(app) : null;
const db = isConfigured ? getFirestore(app) : null;
const analytics = isConfigured ? getAnalytics(app) : null;

// Sanitize App ID
const rawAppId = typeof __app_id !== 'undefined' ? __app_id : 'trade-sync-v1';
const appId = rawAppId.replace(/[^a-zA-Z0-9_-]/g, '_');

// --- Constants ---
const PRESET_ASSETS = {
  'Crypto': ['BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD', 'BNBUSD', 'DOGEUSD', 'ADAUSD', 'MATICUSD'],
  'Forex': ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCAD', 'AUDUSD', 'NZDUSD', 'USDCHF', 'GBP/JPY', 'EUR/JPY'],
  'Commodities': ['XAUUSD (Gold)', 'XAGUSD (Silver)', 'WTI Oil', 'Brent Oil', 'Natural Gas', 'Copper'],
  'Indices': ['US30', 'NAS100', 'SPX500', 'GER40', 'UK100', 'JP225']
};

const EMOTIONS = ['Neutral/Calm', 'Confident', 'Anxious', 'Greedy/FOMO', 'Revenge/Angry', 'Hesitant', 'Euphoric'];
const COMMON_MISTAKES = ['None (Good Trade)', 'Chasing Price', 'Revenge Trading', 'Too Large Size', 'Moved Stop Loss', 'Exit Too Early', 'No Plan', 'Ignored News'];

// --- Gemini API Helper ---
const callGemini = async (prompt) => {
  const apiKey = ""; 
  if (!apiKey && typeof __firebase_config === 'undefined') return "AI features require a Gemini API Key in src/App.jsx";
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "No response generated.";
  } catch (error) { return "Error contacting AI service."; }
};

// --- Components ---
const Toast = ({ message, type, onClose }) => {
  useEffect(() => { const t = setTimeout(onClose, 3000); return () => clearTimeout(t); }, [onClose]);
  const displayMsg = typeof message === 'object' ? JSON.stringify(message) : message;
  return (
    <div className={`fixed bottom-6 right-6 flex items-center gap-3 px-4 py-3 rounded-lg shadow-2xl border z-50 animate-in slide-in-from-bottom-5 fade-in duration-300 ${type === 'success' ? 'bg-slate-900 border-emerald-500/50 text-emerald-400' : 'bg-slate-900 border-red-500/50 text-red-400'}`}>
      {type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />} <span className="text-sm font-semibold">{displayMsg}</span> <button onClick={onClose} className="ml-2 opacity-50 hover:opacity-100"><XCircle size={16}/></button>
    </div>
  );
};

const StatCard = ({ title, value, subtext, icon: Icon, colorClass }) => (
  <div className="bg-slate-800 border border-slate-700 rounded-lg p-5 flex items-start justify-between shadow-sm print:border-gray-300 print:bg-white print:text-black">
    <div><p className="text-slate-400 text-sm font-medium mb-1 print:text-gray-600">{title}</p><h3 className="text-2xl font-bold text-slate-100 print:text-black">{value}</h3>{subtext && typeof subtext !== 'object' && <p className={`text-xs mt-2 ${colorClass} print:text-black font-medium`}>{subtext}</p>}</div>
    <div className={`p-3 rounded-md bg-slate-700/50 ${colorClass} print:bg-gray-100 print:text-black`}><Icon size={20} /></div>
  </div>
);

const TradeStatusBadge = ({ status, pnl }) => {
  if (status === 'Open') return <span className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded text-xs font-semibold border border-blue-500/30 print:text-blue-800 print:border-blue-800">OPEN</span>;
  if (status === 'Pending') return <span className="px-2 py-1 bg-yellow-500/20 text-yellow-400 rounded text-xs font-semibold border border-yellow-500/30 print:text-yellow-800 print:border-yellow-800">PENDING</span>;
  if (pnl > 0) return <span className="px-2 py-1 bg-green-500/20 text-green-400 rounded text-xs font-semibold border border-green-500/30 print:text-green-800 print:border-green-800">WIN</span>;
  if (pnl < 0) return <span className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs font-semibold border border-red-500/30 print:text-red-800 print:border-red-800">LOSS</span>;
  return <span className="px-2 py-1 bg-slate-500/20 text-slate-400 rounded text-xs font-semibold border border-slate-500/30 print:text-gray-800 print:border-gray-800">BE</span>;
};

const Modal = ({ isOpen, onClose, title, children }) => {
  useEffect(() => { const h = (e) => { if (e.key === 'Escape') onClose(); }; if(isOpen) window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [isOpen, onClose]);
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200 print:hidden">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex justify-between items-center p-6 border-b border-slate-800 sticky top-0 bg-slate-900 z-10"><h2 className="text-xl font-bold text-white flex items-center gap-2">{title}</h2><button onClick={onClose} className="text-slate-400 hover:text-white p-1 hover:bg-slate-800 rounded-full"><X size={24} /></button></div><div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true); 
  
  useEffect(() => {
    if (!auth) return;
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed:", error);
      alert("Login failed. Check console for details.");
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  // --- Configuration Check ---
  if (!isConfigured) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-red-500/50 rounded-xl p-8 shadow-2xl">
          <h2 className="text-2xl font-bold text-red-400 mb-4 flex items-center gap-3"><AlertTriangle size={28} /> Setup Required</h2>
          <p className="text-slate-300 mb-6">Replace <code>defaultLocalConfig</code> in <code>src/App.jsx</code> with your Firebase keys.</p>
          <button onClick={() => window.location.reload()} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-lg transition-colors">Reload App</button>
        </div>
      </div>
    );
  }

  // --- Login Screen ---
  if (authLoading) return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400"><Loader2 className="animate-spin w-8 h-8 text-emerald-500" /></div>;

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="text-center mb-8">
          <div className="bg-emerald-600 p-3 rounded-xl inline-block mb-4 shadow-lg shadow-emerald-900/50">
            <TrendingUp className="text-white w-12 h-12" />
          </div>
          <h1 className="text-4xl font-bold text-white mb-2 tracking-tight">TradeSync</h1>
          <p className="text-slate-400">Your Personal Trading Journal</p>
        </div>
        
        <button 
          onClick={handleLogin}
          className="bg-white text-slate-900 hover:bg-slate-100 px-8 py-3 rounded-lg font-bold flex items-center gap-3 transition-transform active:scale-95 shadow-xl"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
          Sign in with Google
        </button>
        <p className="text-xs text-slate-600 mt-8 max-w-xs text-center">
          By signing in, you ensure your trading data is synced securely across all your devices.
        </p>
      </div>
    );
  }

  // --- Main App Content ---
  return <AuthenticatedApp user={user} handleLogout={handleLogout} appId={appId} />;
}

// Extracted main app logic to keep file clean
function AuthenticatedApp({ user, handleLogout, appId }) {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [toast, setToast] = useState(null);
  const [trades, setTrades] = useState([]);
  const [strategies, setStrategies] = useState([]);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  
  // Filters
  const [selectedStrategyFilter, setSelectedStrategyFilter] = useState('all');
  const [selectedSymbolFilter, setSelectedSymbolFilter] = useState('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('all');
  const [selectedTimeFilter, setSelectedTimeFilter] = useState('all');
  const [customDateFilter, setCustomDateFilter] = useState('');
  const [journalPage, setJournalPage] = useState(1);
  
  // UI State
  const [isTradeModalOpen, setIsTradeModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState(null);
  const [isCustomSymbol, setIsCustomSymbol] = useState(false);
  const [tradeForm, setTradeForm] = useState(initialForm());
  
  // Strategies
  const [viewingStrategy, setViewingStrategy] = useState(null); 
  const [isEditingPlan, setIsEditingPlan] = useState(false); 
  const [tempPlanContent, setTempPlanContent] = useState('');
  const [tempStrategyName, setTempStrategyName] = useState('');
  const [tempStrategyAssets, setTempStrategyAssets] = useState([]); 
  const [isPlanGenerating, setIsPlanGenerating] = useState(false);

  // AI
  const [aiAnalysisResult, setAiAnalysisResult] = useState('');
  const [isAiAnalysisModalOpen, setIsAiAnalysisModalOpen] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);

  function initialForm() {
    return { symbol: '', direction: 'Long', entryDate: new Date().toISOString().split('T')[0], entryPrice: '', exitPrice: '', size: '', status: 'Open', pnl: '', risk: '', reward: '', balance: '', strategyId: '', entryReason: '', emotion: 'Neutral/Calm', mistake: 'None (Good Trade)', notes: '', tags: '' };
  }

  const showToast = (msg, type = 'success') => setToast({ message: msg, type });

  // Data Fetching
  useEffect(() => {
    const unsubTrades = onSnapshot(query(collection(db, 'artifacts', appId, 'users', user.uid, 'trades')), (s) => {
      const d = s.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      d.sort((a, b) => new Date(b.entryDate) - new Date(a.entryDate));
      setTrades(d);
    }, (err) => console.error("Trades Sync Error:", err));

    const unsubStrats = onSnapshot(query(collection(db, 'artifacts', appId, 'users', user.uid, 'strategies'), orderBy('createdAt', 'desc')), (s) => {
      setStrategies(s.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      setIsDataLoaded(true);
    }, (err) => { console.error("Strategy Sync Error:", err); setIsDataLoaded(true); });

    return () => { unsubTrades(); unsubStrats(); };
  }, [user, appId]);

  const checkDateFilter = useCallback((dateStr, filter) => {
    if (filter === 'all') return true;
    if (filter === 'custom' && customDateFilter) return dateStr === customDateFilter;
    const d = new Date(dateStr); const today = new Date();
    const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (filter === 'today') return d0.getTime() === t0.getTime();
    if (filter === 'yesterday') { const y = new Date(t0); y.setDate(y.getDate()-1); return d0.getTime() === y.getTime(); }
    if (filter === 'week') { const day = t0.getDay(); const diff = t0.getDate() - day + (day === 0 ? -6 : 1); const mon = new Date(t0.setDate(diff)); return d0 >= mon; }
    if (filter === 'month') return d0.getMonth() === t0.getMonth() && d0.getFullYear() === t0.getFullYear();
    return true;
  }, [customDateFilter]);

  const filteredTrades = useMemo(() => {
    return trades.filter(t => {
      const matchStrategy = selectedStrategyFilter === 'all' || t.strategyId === selectedStrategyFilter;
      const matchSymbol = selectedSymbolFilter === 'all' || t.symbol === selectedSymbolFilter;
      let matchStatus = true;
      if (selectedStatusFilter === 'closed') matchStatus = ['Closed', 'Win', 'Loss'].includes(t.status);
      else if (selectedStatusFilter === 'open') matchStatus = ['Open', 'Pending'].includes(t.status);
      else if (selectedStatusFilter === 'wins') matchStatus = (t.pnl > 0 && ['Closed', 'Win', 'Loss'].includes(t.status));
      else if (selectedStatusFilter === 'losses') matchStatus = (t.pnl <= 0 && ['Closed', 'Win', 'Loss'].includes(t.status));
      const matchTime = checkDateFilter(t.entryDate, selectedTimeFilter);
      return matchStrategy && matchSymbol && matchStatus && matchTime;
    });
  }, [trades, selectedStrategyFilter, selectedSymbolFilter, selectedStatusFilter, selectedTimeFilter, checkDateFilter]);

  const groupedTrades = useMemo(() => {
    const groups = {};
    filteredTrades.forEach(t => { if(!groups[t.entryDate]) groups[t.entryDate]=[]; groups[t.entryDate].push(t); });
    return groups;
  }, [filteredTrades]);

  const visibleDates = useMemo(() => Object.keys(groupedTrades).sort((a,b)=>new Date(b)-new Date(a)).slice(0, journalPage*5), [groupedTrades, journalPage]);
  
  const activeStrategyAssets = useMemo(() => {
    if (!tradeForm.strategyId) return PRESET_ASSETS;
    const s = strategies.find(x => x.id === tradeForm.strategyId);
    if (!s || !s.assets || s.assets.length === 0) return PRESET_ASSETS;
    const f = {}; let has = false;
    Object.keys(PRESET_ASSETS).forEach(cat => { const m = PRESET_ASSETS[cat].filter(a => s.assets.includes(a)); if(m.length){ f[cat]=m; has=true; }});
    const flat = Object.values(PRESET_ASSETS).flat(); const cust = s.assets.filter(a => !flat.includes(a));
    if(cust.length) { f['Custom']=cust; has=true; }
    return has ? f : PRESET_ASSETS;
  }, [tradeForm.strategyId, strategies]);

  const stats = useMemo(() => {
    const closed = filteredTrades.filter(t => ['Closed', 'Win', 'Loss'].includes(t.status));
    const wins = closed.filter(t => t.pnl > 0);
    const losses = closed.filter(t => t.pnl <= 0);
    const winRate = closed.length > 0 ? ((wins.length / closed.length) * 100).toFixed(1) : 0;
    const totalPnL = closed.reduce((acc, t) => acc + (t.pnl || 0), 0);
    const grossP = wins.reduce((acc, t) => acc + t.pnl, 0);
    const grossL = Math.abs(losses.reduce((acc, t) => acc + t.pnl, 0));
    const pf = grossL === 0 ? (grossP > 0 ? "∞" : 0) : (grossP / grossL).toFixed(2);
    
    const pairPerf = {}; const errCounts = {};
    closed.forEach(t => {
      pairPerf[t.symbol] = (pairPerf[t.symbol] || 0) + t.pnl;
      if (t.mistake && t.mistake !== 'None (Good Trade)') errCounts[t.mistake] = (errCounts[t.mistake] || 0) + 1;
    });
    const bestPair = Object.entries(pairPerf).sort((a,b) => b[1]-a[1])[0];
    const topMistake = Object.entries(errCounts).sort((a,b) => b[1]-a[1])[0];

    return { 
      totalTrades: closed.length, winRate, totalPnL, pf, 
      openTrades: trades.filter(t => ['Open', 'Pending'].includes(t.status)).length,
      avgWin: wins.length ? grossP/wins.length : 0, avgLoss: losses.length ? grossL/losses.length : 0,
      expectancy: (wins.length/closed.length * (grossP/wins.length || 0)) - (losses.length/closed.length * (grossL/losses.length || 0)),
      bestPair: bestPair ? bestPair[0] : 'None', bestPairPnL: bestPair ? bestPair[1] : 0,
      topMistake: topMistake ? topMistake[0] : 'None'
    };
  }, [filteredTrades, trades]);

  const handleSaveTrade = async (e) => {
    e.preventDefault();
    const data = { ...tradeForm, symbol: tradeForm.symbol.toUpperCase(), entryPrice: parseFloat(tradeForm.entryPrice)||0, exitPrice: parseFloat(tradeForm.exitPrice)||0, size: parseFloat(tradeForm.size)||0, pnl: parseFloat(tradeForm.pnl)||0, risk: parseFloat(tradeForm.risk)||0, reward: parseFloat(tradeForm.reward)||0, balance: parseFloat(tradeForm.balance)||0, updatedAt: serverTimestamp() };
    try {
      if (editingTrade) await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'trades', editingTrade.id), data);
      else await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'trades'), { ...data, createdAt: serverTimestamp() });
      setIsTradeModalOpen(false); showToast("Trade Saved");
    } catch (e) { console.error(e); showToast("Error saving trade", "error"); }
  };

  const handleCreateStrategy = async () => {
    const n = prompt("Strategy Name:"); if(!n) return;
    try {
      const ref = await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'strategies'), { name: n, content: '# Plan', assets: [], createdAt: serverTimestamp() });
      setViewingStrategy({ id: ref.id, name: n, content: '# Plan', assets: [] });
      setTempStrategyName(n); setTempPlanContent('# Plan'); setTempStrategyAssets([]); setIsEditingPlan(true);
      showToast("Strategy Created");
    } catch(e) { console.error(e); showToast("Error creating strategy", "error"); }
  };

  const handleSaveStrategy = async () => {
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'strategies', viewingStrategy.id), { name: tempStrategyName, content: tempPlanContent, assets: tempStrategyAssets, updatedAt: serverTimestamp() });
      setViewingStrategy(prev => ({ ...prev, name: tempStrategyName, content: tempPlanContent, assets: tempStrategyAssets }));
      setIsEditingPlan(false); showToast("Strategy Updated");
    } catch(e) { console.error(e); showToast("Error updating strategy", "error"); }
  };

  const handleAnalyzeTrade = async (trade) => {
    setIsAiLoading(true); setIsAiAnalysisModalOpen(true); setAiAnalysisResult(''); 
    const stratName = strategies.find(s => s.id === trade.strategyId)?.name || 'General';
    const prompt = `Analyze trade: Symbol ${trade.symbol}, ${trade.direction}, Entry ${trade.entryPrice}, Exit ${trade.exitPrice}, PnL ${trade.pnl}, Strategy ${stratName}, Emotion: ${trade.emotion}, Mistake: ${trade.mistake}, Reason: ${trade.entryReason}, Notes: "${trade.notes}". Give 3 bullet points: Technical rating, Psychology check, Tip for next time.`;
    const analysis = await callGemini(prompt);
    setAiAnalysisResult(analysis); setIsAiLoading(false);
  };

  const handleExportCSV = () => {
    const h = ['Date','Symbol','Dir','Size','P&L','Balance','Mistake','Note'];
    const r = filteredTrades.map(t => [t.entryDate, t.symbol, t.direction, t.size, t.pnl, t.balance, t.mistake, `"${t.notes}"`]);
    const csvContent = [h.join(','), ...r.map(row => row.join(','))].join('\n');
    const b = new Blob([csvContent], {type:'text/csv'});
    const url = URL.createObjectURL(b); const a = document.createElement('a'); a.href=url; a.download='journal.csv'; a.click();
  };

  const FilterSelect = ({ value, onChange, options, icon: Icon }) => (
    <div className="relative">
      <select value={value} onChange={(e) => onChange(e.target.value)} className="appearance-none bg-slate-800 text-white pl-9 pr-8 py-2 rounded-lg border border-slate-700 focus:outline-none focus:border-emerald-500 text-sm font-medium cursor-pointer hover:bg-slate-750 transition-colors print:hidden">
        {options.map(opt => <option key={opt.val} value={opt.val}>{opt.label}</option>)}
      </select>
      <Icon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 print:hidden" />
      <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 print:hidden" />
    </div>
  );

  const formatCurrency = (val) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);

  if (!isDataLoaded) return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400"><Activity className="w-10 h-10 mb-4 animate-spin text-emerald-500"/></div>;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-emerald-500/30 print:bg-white print:text-black">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      
      {/* Sidebar */}
      <nav className="fixed bottom-0 w-full md:w-64 md:h-screen md:top-0 md:left-0 bg-slate-900 border-t md:border-r border-slate-800 z-40 flex md:flex-col justify-between print:hidden">
        <div className="flex-1">
          <div className="hidden md:flex items-center gap-3 px-6 py-8 mb-6">
            <div className="bg-emerald-600 p-2 rounded-lg"><TrendingUp className="text-white" size={24} /></div>
            <div><h1 className="text-xl font-bold text-white">TradeSync</h1><p className="text-xs text-slate-500">Journal & Plan</p></div>
          </div>
          <div className="flex md:flex-col w-full px-2 gap-1 overflow-x-auto md:overflow-visible">
            {[ {id:'dashboard',icon:Activity,l:'Dashboard'}, {id:'journal',icon:BookOpen,l:'Journal'}, {id:'reports',icon:BarChart2,l:'Reports'}, {id:'strategies',icon:Folder,l:'Strategies'} ].map(t => (
              <button key={t.id} onClick={() => setActiveTab(t.id)} className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all min-w-max ${activeTab === t.id ? 'bg-emerald-500/10 text-emerald-400' : 'text-slate-400 hover:bg-slate-800'}`}>
                <t.icon size={20} /><span className="hidden md:block">{t.l}</span>
              </button>
            ))}
          </div>
        </div>
        
        {/* Logout Button (Desktop) */}
        <div className="p-4 hidden md:block">
          <button onClick={handleLogout} className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-red-400 hover:bg-slate-800 transition-colors w-full">
            <LogOut size={20} /> Logout
          </button>
        </div>
      </nav>

      {/* Main */}
      <main className="md:ml-64 min-h-screen pb-24 md:pb-8 print:ml-0 print:pb-0 print:h-auto p-4 md:p-8 max-w-7xl mx-auto print:p-0">
        
        {/* Mobile Header */}
        <div className="md:hidden flex justify-between mb-6 items-center print:hidden">
          <div className="flex items-center gap-2"><div className="bg-emerald-600 p-1 rounded"><TrendingUp size={16} className="text-white"/></div><span className="font-bold text-white">TradeSync</span></div>
          <div className="flex gap-2">
            <button onClick={handleLogout} className="bg-slate-800 text-red-400 p-2 rounded-lg"><LogOut size={20}/></button>
            <button onClick={() => { setTradeForm(initialForm()); setIsTradeModalOpen(true); }} className="bg-emerald-600 text-white p-2 rounded-lg shadow-lg"><Plus size={20}/></button>
          </div>
        </div>

        {/* DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="flex flex-col sm:flex-row justify-between gap-4">
              <h2 className="text-2xl font-bold text-white">Overview</h2>
              <div className="flex gap-2">
                {selectedTimeFilter === 'custom' && (
                  <input type="date" value={customDateFilter} onChange={e=>setCustomDateFilter(e.target.value)} className="bg-slate-800 text-white px-3 py-2 rounded-lg text-sm border border-slate-700 outline-none"/>
                )}
                <FilterSelect value={selectedTimeFilter} onChange={setSelectedTimeFilter} icon={Calendar} options={[
                      {val: 'all', label: 'All Time'}, {val: 'today', label: 'Today'}, {val: 'week', label: 'This Week'}, {val: 'month', label: 'This Month'}, {val: 'custom', label: 'Specific Date'}
                    ]} />
                <FilterSelect value={selectedStrategyFilter} onChange={setSelectedStrategyFilter} icon={Filter} options={[
                      {val: 'all', label: 'All Strategies'}, ...strategies.map(s => ({val: s.id, label: s.name}))
                    ]} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard title="Net P&L" value={new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(stats.totalPnL)} subtext={stats.totalPnL >= 0 ? "Profit" : "Loss"} colorClass={stats.totalPnL >= 0 ? "text-emerald-400" : "text-red-400"} icon={Wallet} />
              <StatCard title="Win Rate" value={`${stats.winRate}%`} subtext={`${stats.totalTrades} Closed`} colorClass="text-blue-400" icon={Target} />
              <StatCard title="Best Asset" value={stats.bestPair} subtext={new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(stats.bestPairPnL)} colorClass="text-purple-400" icon={TrendingUp} />
              <StatCard title="Top Leak" value={stats.topMistake} subtext="Check Plan" colorClass="text-yellow-400" icon={AlertTriangle} />
            </div>
            
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="p-6 border-b border-slate-800 flex justify-between"><h3 className="font-bold text-white">Recent Activity</h3><button onClick={()=>{setActiveTab('journal');setSelectedStatusFilter('closed')}} className="text-emerald-400 text-sm">View All</button></div>
              <table className="w-full text-left text-sm text-slate-400">
                <thead className="bg-slate-950/50 text-xs uppercase"><tr><th className="px-6 py-4">Date</th><th className="px-6 py-4">Symbol</th><th className="px-6 py-4">Status</th><th className="px-6 py-4 text-right">P&L</th></tr></thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredTrades.slice(0,5).map(t => (
                    <tr key={t.id} className="hover:bg-slate-800/50">
                      <td className="px-6 py-4">{t.entryDate}</td>
                      <td className="px-6 py-4 text-white font-medium">{t.symbol}</td>
                      <td className="px-6 py-4"><TradeStatusBadge status={t.status} pnl={t.pnl}/></td>
                      <td className={`px-6 py-4 text-right font-mono ${t.pnl>0?'text-emerald-400':t.pnl<0?'text-red-400':'text-slate-400'}`}>{t.pnl?`$${t.pnl}`:'-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* JOURNAL */}
        {activeTab === 'journal' && (
          <div className="space-y-6 animate-in fade-in duration-300">
            <div className="flex flex-col lg:flex-row justify-between gap-4">
              <h2 className="text-2xl font-bold text-white">Journal</h2>
              <div className="flex flex-wrap gap-2">
                {selectedTimeFilter === 'custom' && (
                  <input type="date" value={customDateFilter} onChange={e=>setCustomDateFilter(e.target.value)} className="bg-slate-800 text-white px-3 py-2 rounded-lg text-sm border border-slate-700 outline-none"/>
                )}
                <FilterSelect value={selectedTimeFilter} onChange={setSelectedTimeFilter} icon={Calendar} options={[
                      {val: 'all', label: 'All Time'}, {val: 'today', label: 'Today'}, {val: 'yesterday', label: 'Yesterday'}, {val: 'week', label: 'This Week'}, {val: 'month', label: 'This Month'}, {val: 'custom', label: 'Specific Date'}
                    ]} />
                <FilterSelect value={selectedStatusFilter} onChange={setSelectedStatusFilter} icon={Clock} options={[
                  {val:'all', label:'All Status'}, 
                  {val:'closed', label:'Closed'}, 
                  {val:'open', label:'Open'},
                  {val:'wins', label:'Wins Only'},
                  {val:'losses', label:'Losses Only'}
                ]} />
                <FilterSelect value={selectedStrategyFilter} onChange={setSelectedStrategyFilter} icon={Filter} options={[{val:'all', label:'All Strategies'}, ...strategies.map(s => ({val:s.id, label:s.name}))]} />
                <button onClick={() => { setTradeForm(initialForm()); setIsTradeModalOpen(true); }} className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-medium shadow-lg hover:shadow-emerald-900/20"><Plus size={16}/> New Trade</button>
              </div>
            </div>
            
            {visibleDates.map(date => (
              <div key={date}>
                <h3 className="text-sm font-bold text-slate-500 uppercase mb-2 ml-1 flex items-center gap-2"><Calendar size={14}/> {date}</h3>
                <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden mb-4">
                  <table className="w-full text-left text-sm text-slate-400">
                    <thead className="bg-slate-950/50 text-xs uppercase"><tr><th className="px-6 py-3 w-24">Pair</th><th className="px-6 py-3">Outcome</th><th className="px-6 py-3">Psych</th><th className="px-6 py-3 text-right">P&L</th><th className="px-6 py-3 text-right">Actions</th></tr></thead>
                    <tbody className="divide-y divide-slate-800">
                      {groupedTrades[date].map(t => (
                        <tr key={t.id} className="hover:bg-slate-800/30">
                          <td className="px-6 py-4"><div><span className="text-white font-bold">{t.symbol}</span><div className={`text-xs ${t.direction==='Long'?'text-emerald-400':'text-red-400'}`}>{t.direction}</div></div></td>
                          <td className="px-6 py-4"><TradeStatusBadge status={t.status} pnl={t.pnl}/></td>
                          <td className="px-6 py-4 text-xs">{t.emotion !== 'Neutral/Calm' && <span className="flex items-center gap-1 text-slate-300"><Brain size={12}/>{t.emotion}</span>}{t.mistake !== 'None (Good Trade)' && <span className="flex items-center gap-1 text-red-400 mt-1"><AlertTriangle size={12}/>{t.mistake}</span>}</td>
                          <td className={`px-6 py-4 text-right font-mono ${t.pnl>0?'text-emerald-400':t.pnl<0?'text-red-400':'text-slate-400'}`}>{t.pnl?`$${t.pnl}`:'-'}</td>
                          <td className="px-6 py-4 text-right"><div className="flex justify-end gap-2">
                            <button onClick={()=>{setTradeForm({...t, id:null, createdAt:null, updatedAt:null, entryDate: new Date().toISOString().split('T')[0], pnl:'', status:'Open'}); setIsTradeModalOpen(true);}} className="p-2 hover:bg-blue-900/30 text-blue-400 rounded"><Copy size={14}/></button>
                            <button onClick={()=>{setTradeForm(t); setEditingTrade(t); setIsTradeModalOpen(true);}} className="p-2 hover:bg-slate-700 text-white rounded"><Edit2 size={14}/></button>
                            <button onClick={async()=>{if(confirm('Delete?')) await deleteDoc(doc(db,'artifacts',appId,'users',user.uid,'trades',t.id))}} className="p-2 hover:bg-red-900/30 text-red-400 rounded"><Trash2 size={14}/></button>
                          </div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            {Object.keys(groupedTrades).length > visibleDates.length && <div className="text-center"><button onClick={()=>setJournalPage(p=>p+1)} className="text-sm bg-slate-800 px-4 py-2 rounded text-slate-300">Load More</button></div>}
          </div>
        )}

        {/* REPORTS */}
        {activeTab === 'reports' && (
          <div className="space-y-8 animate-in fade-in">
            <div className="flex justify-between items-center print:hidden"><h2 className="text-2xl font-bold text-white">Reports</h2><div className="flex gap-2"><button onClick={handleExportCSV} className="bg-slate-800 text-emerald-400 px-4 py-2 rounded text-sm border border-slate-700 flex gap-2 items-center"><FileSpreadsheet size={16}/> CSV</button><button onClick={()=>window.print()} className="bg-emerald-600 text-white px-4 py-2 rounded text-sm flex gap-2 items-center"><Printer size={16}/> Print</button></div></div>
            <div className="hidden print:block"><h1 className="text-3xl font-bold text-black">Trading Report</h1></div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl print:bg-white print:border-gray-300"><h3 className="text-slate-400 text-sm mb-2">Avg Win</h3><p className="text-2xl font-bold text-emerald-400 print:text-black">${stats.avgWin.toFixed(2)}</p></div>
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl print:bg-white print:border-gray-300"><h3 className="text-slate-400 text-sm mb-2">Avg Loss</h3><p className="text-2xl font-bold text-red-400 print:text-black">${stats.avgLoss.toFixed(2)}</p></div>
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl print:bg-white print:border-gray-300"><h3 className="text-slate-400 text-sm mb-2">Expectancy</h3><p className="text-2xl font-bold text-white print:text-black">${stats.expectancy.toFixed(2)}</p></div>
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl print:bg-white print:border-gray-300"><h3 className="text-slate-400 text-sm mb-2">Profit Factor</h3><p className="text-2xl font-bold text-white print:text-black">{stats.pf}</p></div>
            </div>
            <div className="mt-8">
              <h3 className="text-xl font-bold text-white mb-4 print:text-black">History</h3>
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden print:border-gray-300 print:bg-white">
                <table className="w-full text-left text-sm text-slate-400 print:text-black">
                  <thead className="bg-slate-950/50 print:bg-gray-100 uppercase text-xs"><tr><th className="px-4 py-2">Date</th><th className="px-4 py-2">Symbol</th><th className="px-4 py-2">Size</th><th className="px-4 py-2 text-right">P&L</th><th className="px-4 py-2 text-right">Bal</th><th className="px-4 py-2">Note</th></tr></thead>
                  <tbody className="divide-y divide-slate-800 print:divide-gray-200">
                    {filteredTrades.map(t=>(<tr key={t.id}><td className="px-4 py-2">{t.entryDate}</td><td className="px-4 py-2">{t.symbol}</td><td className="px-4 py-2">{t.size}</td><td className={`px-4 py-2 text-right ${t.pnl>0?'text-emerald-400':'text-red-400'} print:text-black`}>{t.pnl}</td><td className="px-4 py-2 text-right">{t.balance}</td><td className="px-4 py-2 truncate max-w-xs">{t.notes}</td></tr>))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* STRATEGIES */}
        {activeTab === 'strategies' && (
          <div className="space-y-6 animate-in fade-in">
            {!viewingStrategy ? (
              <>
                <div className="flex justify-between items-center"><h2 className="text-2xl font-bold text-white">Strategies</h2><button onClick={handleCreateStrategy} className="bg-emerald-600 text-white px-4 py-2 rounded-lg flex gap-2 items-center"><Plus size={18}/> Create</button></div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {strategies.map(s => (
                    <div key={s.id} onClick={()=>{setViewingStrategy(s); setTempPlanContent(s.content); setTempStrategyName(s.name); setTempStrategyAssets(s.assets||[]); setIsEditingPlan(false)}} className="bg-slate-900 border border-slate-800 p-6 rounded-xl hover:border-emerald-500/50 cursor-pointer">
                      <div className="flex justify-between mb-4"><Target className="text-emerald-500" size={24}/><span className="text-xs bg-slate-950 px-2 py-1 rounded text-slate-500">{trades.filter(t=>t.strategyId===s.id).length} Trades</span></div>
                      <h3 className="font-bold text-white mb-2">{s.name}</h3><p className="text-sm text-slate-500 line-clamp-2">{s.content}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between items-center"><button onClick={()=>{setViewingStrategy(null)}} className="p-2 bg-slate-800 rounded text-slate-400"><ArrowLeft/></button><div className="flex gap-2">{isEditingPlan ? <><button onClick={()=>setIsEditingPlan(false)} className="px-4 py-2 bg-slate-800 text-white rounded">Cancel</button><button onClick={handleSaveStrategy} className="px-4 py-2 bg-emerald-600 text-white rounded">Save</button></> : <button onClick={()=>setIsEditingPlan(true)} className="px-4 py-2 bg-slate-800 text-emerald-400 border border-slate-700 rounded">Edit</button>}</div></div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[70vh]">
                  <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden p-6">
                    {isEditingPlan ? <textarea value={tempPlanContent} onChange={e=>setTempPlanContent(e.target.value)} className="w-full h-full bg-transparent outline-none text-slate-300 resize-none font-mono"/> : <div className="prose prose-invert max-w-none whitespace-pre-wrap text-slate-300">{viewingStrategy.content}</div>}
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 overflow-y-auto">
                    {isEditingPlan ? (
                      <>
                        <h3 className="font-bold text-white mb-4">Allowed Assets</h3>
                        <div className="space-y-4">{Object.keys(PRESET_ASSETS).map(cat=><div key={cat}><h4 className="text-xs uppercase text-slate-500 mb-2">{cat}</h4><div className="flex flex-wrap gap-2">{PRESET_ASSETS[cat].map(a=><button key={a} onClick={()=>{setTempStrategyAssets(p=>p.includes(a)?p.filter(x=>x!==a):[...p,a])}} className={`text-xs px-2 py-1 rounded ${tempStrategyAssets.includes(a)?'bg-emerald-600 text-white':'bg-slate-800 text-slate-400'}`}>{a}</button>)}</div></div>)}</div>
                      </>
                    ) : (
                      <>
                        <h3 className="font-bold text-white mb-4 flex gap-2 items-center"><AlertTriangle size={16} className="text-yellow-500"/> Common Mistakes</h3>
                        {(() => {
                          const errs = {}; trades.filter(t=>t.strategyId===viewingStrategy.id && t.mistake && t.mistake !== 'None (Good Trade)').forEach(t=>errs[t.mistake]=(errs[t.mistake]||0)+1);
                          const sorted = Object.entries(errs).sort((a,b)=>b[1]-a[1]);
                          return sorted.length ? sorted.map(([m,count])=><div key={m} className="flex justify-between text-sm text-slate-300 mb-2"><span>{m}</span><span className="text-red-400">{count}x</span></div>) : <p className="text-slate-500 text-sm">No mistakes recorded.</p>;
                        })()}
                        <div className="mt-6 pt-6 border-t border-slate-800"><h4 className="font-bold text-white mb-2">Assets</h4><div className="flex flex-wrap gap-2">{viewingStrategy.assets?.map(a=><span key={a} className="text-xs bg-slate-800 px-2 py-1 rounded text-slate-300">{a}</span>)}</div></div>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Trade Modal */}
      <Modal isOpen={isTradeModalOpen} onClose={() => setIsTradeModalOpen(false)} title={editingTrade ? "Edit Trade" : "Log Trade"}>
        <form onSubmit={handleSaveTrade} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="text-xs text-slate-400">Symbol</label>{isCustomSymbol ? <input required value={tradeForm.symbol} onChange={e=>setTradeForm({...tradeForm,symbol:e.target.value.toUpperCase()})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white" placeholder="Ticker"/> : <select required value={tradeForm.symbol} onChange={e=>setTradeForm({...tradeForm,symbol:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"><option value="" disabled>Select</option>{Object.keys(activeStrategyAssets).map(cat=><optgroup key={cat} label={cat}>{activeStrategyAssets[cat].map(a=><option key={a} value={a}>{a}</option>)}</optgroup>)}</select>}</div>
            <div><label className="text-xs text-slate-400">Direction</label><select value={tradeForm.direction} onChange={e=>setTradeForm({...tradeForm,direction:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"><option>Long</option><option>Short</option></select></div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div><label className="text-xs text-slate-400">Entry</label><input type="number" step="any" value={tradeForm.entryPrice} onChange={e=>setTradeForm({...tradeForm,entryPrice:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"/></div>
            <div><label className="text-xs text-slate-400">Exit</label><input type="number" step="any" value={tradeForm.exitPrice} onChange={e=>setTradeForm({...tradeForm,exitPrice:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"/></div>
            <div><label className="text-xs text-slate-400">Date</label><input type="date" required value={tradeForm.entryDate} onChange={e=>setTradeForm({...tradeForm,entryDate:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"/></div>
          </div>
          <div className="grid grid-cols-3 gap-4 bg-slate-800/30 p-3 rounded border border-slate-800">
            <div><label className="text-xs text-slate-400">Risk $</label><input type="number" step="any" value={tradeForm.risk} onChange={e=>setTradeForm({...tradeForm,risk:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"/></div>
            <div><label className="text-xs text-slate-400">Reward $</label><input type="number" step="any" value={tradeForm.reward} onChange={e=>setTradeForm({...tradeForm,reward:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"/></div>
            <div><label className="text-xs text-slate-400">Bal $</label><input type="number" step="any" value={tradeForm.balance} onChange={e=>setTradeForm({...tradeForm,balance:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"/></div>
            <div className="col-span-3 grid grid-cols-2 gap-4">
               <div><label className="text-xs text-slate-400">Lot Size</label><input type="number" step="any" value={tradeForm.size} onChange={e=>setTradeForm({...tradeForm,size:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"/></div>
               <div><label className="text-xs text-slate-400">P&L $</label><input type="number" step="any" value={tradeForm.pnl} onChange={e=>setTradeForm({...tradeForm,pnl:e.target.value})} className={`w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 ${tradeForm.pnl>0?'text-green-400':'text-red-400'}`}/></div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
             <div><label className="text-xs text-slate-400">Emotion</label><select value={tradeForm.emotion} onChange={e=>setTradeForm({...tradeForm,emotion:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white">{EMOTIONS.map(e=><option key={e}>{e}</option>)}</select></div>
             <div><label className="text-xs text-slate-400">Mistake</label><select value={tradeForm.mistake} onChange={e=>setTradeForm({...tradeForm,mistake:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white">{COMMON_MISTAKES.map(m=><option key={m}>{m}</option>)}</select></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
             <div><label className="text-xs text-slate-400">Status</label><select value={tradeForm.status} onChange={e=>setTradeForm({...tradeForm,status:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white"><option>Open</option><option>Closed</option><option>Pending</option></select></div>
             <div><label className="text-xs text-slate-400">Strategy</label><select value={tradeForm.strategyId} onChange={e=>setTradeForm({...tradeForm,strategyId:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white">{strategies.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          </div>
          <div><label className="text-xs text-slate-400">Reason</label><input type="text" value={tradeForm.entryReason} onChange={e=>setTradeForm({...tradeForm,entryReason:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white" placeholder="Why did you take this?"/></div>
          <div><label className="text-xs text-slate-400">Notes</label><textarea rows="2" value={tradeForm.notes} onChange={e=>setTradeForm({...tradeForm,notes:e.target.value})} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white resize-none"/></div>
          <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-lg flex justify-center items-center gap-2"><Save size={18}/> {editingTrade?'Update':'Log'}</button>
        </form>
      </Modal>

      {/* AI Analysis Modal - Added Back */}
      <Modal isOpen={isAiAnalysisModalOpen} onClose={() => setIsAiAnalysisModalOpen(false)} title={<div className="flex items-center gap-2"><Brain className="text-purple-400" /> AI Coach</div>}>
        <div className="space-y-4">
          {isAiLoading ? (
             <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                <Loader2 className="animate-spin mb-4 text-purple-500" size={32} />
                <p>Analyzing price action and psychology...</p>
             </div>
          ) : (
            <div className="bg-slate-950 rounded-lg p-6 border border-slate-800">
               <div className="prose prose-invert prose-purple max-w-none text-sm">
                  {aiAnalysisResult.split('\n').map((line, i) => {
                     if (line.includes('1.') || line.includes('2.') || line.includes('3.')) {
                        return <p key={i} className="font-semibold text-slate-200 mb-2">{line}</p>
                     }
                     return <p key={i} className="text-slate-400 mb-2">{line}</p>
                  })}
               </div>
               <div className="mt-6 pt-4 border-t border-slate-800 text-xs text-slate-500 text-center">
                  AI analysis based on provided trade notes and data.
               </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}