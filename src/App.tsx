import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, 
  Mic, 
  Clock, 
  ArrowRight, 
  Plus, 
  Settings, 
  Play, 
  BookOpen, 
  LogOut,
  Sparkles,
  RefreshCw,
  Trophy,
  History,
  Share2,
  CheckCircle2,
  Info,
  ChevronRight,
  X
} from 'lucide-react';

// --- Types ---
interface Player {
  userId: string;
  name: string;
}

interface StorySegment {
  userName: string;
  text: string;
}

interface Room {
  id: string;
  status: 'waiting' | 'playing' | 'finished';
  players: Player[];
  currentTurnIndex: number;
  config: { 
    mode: 'rounds' | 'duration'; 
    value: number;
    difficulty: 'easy' | 'medium' | 'hard';
  };
  segments: StorySegment[];
}

export default function App() {
  const [user, setUser] = useState<{ id: string; name: string } | null>(null);
  const [nickname, setNickname] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [socket, setSocket] = useState<WebSocket | null>(null);
  const [view, setView] = useState<'landing' | 'lobby' | 'game' | 'results'>('landing');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [lastSegmentText, setLastSegmentText] = useState("");
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [finalData, setFinalData] = useState<any>(null);
  const [showTutorial, setShowTutorial] = useState(false);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');

  useEffect(() => {
    const savedUser = localStorage.getItem('echo_user');
    if (savedUser) {
      setUser(JSON.parse(savedUser));
    }
  }, []);

  useEffect(() => {
    const hasSeen = localStorage.getItem('hasSeenTutorial');
    if (!hasSeen && user) {
      setShowTutorial(true);
    }
  }, [user]);

  const login = () => {
    if (!nickname.trim()) return;
    const newUser = { id: Math.random().toString(36).substring(7), name: nickname };
    setUser(newUser);
    localStorage.setItem('echo_user', JSON.stringify(newUser));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('echo_user');
    setView('landing');
    setRoom(null);
  };

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<any>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (user) {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}`);
      
      ws.onopen = () => setSocket(ws);
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        switch (data.type) {
          case "ROOM_UPDATE":
            setRoom(data.room);
            if (data.room.status === 'waiting') setView('lobby');
            break;
          case "GAME_STARTED":
            setRoom(data.room);
            setView('game');
            break;
          case "SEGMENT_ADDED":
            setRoom(prev => prev ? { 
              ...prev, 
              segments: [...prev.segments, data.segment],
              currentTurnIndex: data.nextTurnIndex 
            } : null);
            break;
          case "GAME_FINISHED":
            setRoom(data.room);
            if (view !== 'results') handleFinalize(data.room);
            break;
        }
      };
      ws.onclose = () => setSocket(null);
      return () => ws.close();
    }
  }, [user, view]);

  useEffect(() => {
    if (isRecording) {
      timerRef.current = window.setInterval(() => {
        setRecordingTime(prev => {
          if (prev >= 30) { stopRecording(); return 30; }
          return prev + 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setRecordingTime(0);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isRecording]);

  const joinRoom = (rid?: string) => {
    const id = rid || prompt("Enter Room ID:") || "global";
    const name = user?.name || "Player";
    socket?.send(JSON.stringify({ type: "JOIN_ROOM", roomId: id, userId: user?.id, name }));
  };

  const handleStartGame = () => {
    socket?.send(JSON.stringify({ 
      type: "START_GAME",
      config: { difficulty }
    }));
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        recognition.onresult = (event: any) => {
          let transcript = "";
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            transcript += event.results[i][0].transcript;
          }
          setLastSegmentText(transcript);
        };
        recognition.start();
        recognitionRef.current = recognition;
      }
      recorder.start();
      setIsRecording(true);
    } catch (err) { alert("Microphone access needed"); }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current?.stream.getTracks().forEach(t => t.stop());
    recognitionRef.current?.stop();
    setIsRecording(false);
  };

  const submitSegment = () => {
    if (!lastSegmentText.trim()) return;
    if (recordingTime < 15) {
      alert("Minimum 15 seconds required for a good story segment!");
      return;
    }
    socket?.send(JSON.stringify({ type: "SUBMIT_SEGMENT", text: lastSegmentText, userName: user?.name || "Player" }));
    setLastSegmentText("");
  };

  const speakSegment = (text: string) => {
    const utterance = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(utterance);
  };

  const handleFinalize = async (currentRoom?: Room) => {
    const activeRoom = currentRoom || room;
    if (!activeRoom) return;
    setIsFinalizing(true);
    setView('results');
    try {
      const res = await fetch("/api/game/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          roomId: activeRoom.id, 
          segments: activeRoom.segments,
          difficulty: activeRoom.config.difficulty 
        })
      });
      const data = await res.json();
      setFinalData(data);
    } catch (err) { console.error(err); } finally { setIsFinalizing(false); }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-natural-cream text-natural-text flex flex-col items-center justify-center p-6 text-center">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-md w-full space-y-8">
          <div className="inline-flex p-4 rounded-3xl bg-natural-olive text-white shadow-xl shadow-natural-olive/20"><Mic size={40} /></div>
          <h1 className="text-5xl font-serif italic font-bold tracking-tight text-natural-dark">EchoStory</h1>
          <p className="text-natural-text/70 text-lg">Collaborative voice storytelling. Invite friends, record segments, and let AI craft the saga.</p>
          
          <div className="space-y-4">
            <input 
              type="text" 
              placeholder="What should we call you?" 
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="w-full py-5 px-6 rounded-2xl border-2 border-natural-border bg-white text-lg font-bold placeholder:text-natural-text/30 focus:border-natural-terracotta transition-colors outline-none"
            />
            <button 
              onClick={login} 
              disabled={!nickname.trim()}
              className="w-full py-5 bg-natural-terracotta disabled:opacity-50 text-white rounded-2xl font-bold text-lg flex items-center justify-center gap-2 shadow-lg shadow-natural-terracotta/20 hover:scale-[1.02] active:scale-95 transition-all"
            >
              Start Weaving <ArrowRight />
            </button>
          </div>
          <p className="text-[10px] text-natural-text/50 uppercase tracking-[0.2em] font-bold">Free for all during beta</p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-natural-cream text-natural-text font-sans selection:bg-natural-orange/20">
      {showTutorial && (
        <TutorialOverlay onClose={() => {
          localStorage.setItem('hasSeenTutorial', 'true');
          setShowTutorial(false);
        }} />
      )}

      {view === 'landing' && (
        <div className="p-6 space-y-8 max-w-lg mx-auto pt-12">
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-natural-olive flex items-center justify-center text-white font-serif italic font-bold text-xl">
                {user.name[0].toUpperCase()}
              </div>
              <div className="flex flex-col">
                <p className="font-bold text-natural-dark text-sm tracking-tight">{user.name}</p>
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-natural-olive" />
                  <span className="text-[10px] font-bold text-natural-olive uppercase tracking-wider">Echo Weaver</span>
                </div>
              </div>
            </div>
            <button onClick={logout} className="p-2.5 bg-white rounded-xl border border-natural-border text-natural-text/50 hover:text-natural-terracotta hover:border-natural-terracotta/30 transition-all"><LogOut size={18} /></button>
          </header>

          <div className="bg-white border border-natural-border rounded-[2.5rem] p-8 shadow-xl shadow-natural-dark/5 space-y-6">
            <div className="space-y-1">
              <h2 className="text-3xl font-serif italic font-bold text-natural-dark">Katha Loop</h2>
              <p className="text-natural-text/60 text-sm font-medium">Collaborative legend creation</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <button onClick={() => joinRoom(Math.random().toString(36).substring(7))} className="flex flex-col items-center gap-3 p-5 bg-natural-terracotta text-white rounded-3xl font-bold text-xs uppercase tracking-widest hover:translate-y-[-2px] transition-all shadow-lg shadow-natural-terracotta/20">
                <Plus size={24} /> New Loop
              </button>
              <button onClick={() => joinRoom()} className="flex flex-col items-center gap-3 p-5 bg-white border-2 border-natural-border text-natural-text rounded-3xl font-bold text-xs uppercase tracking-widest hover:translate-y-[-2px] transition-all hover:border-natural-terracotta/30">
                <Users size={24} /> Join Circle
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="font-bold text-[10px] uppercase tracking-[0.2em] text-natural-text/40 px-2 flex items-center gap-2"><History size={14} /> The Chronicle</h3>
            <div className="p-16 text-center bg-white/50 rounded-[2rem] border-2 border-dashed border-natural-border text-natural-text/30 text-xs font-bold leading-relaxed italic">
              Your saga hasn't begun yet.<br/>Create a new loop to weave your first legend.
            </div>
          </div>
        </div>
      )}

      {view === 'lobby' && room && (
        <div className="p-6 space-y-8 max-w-lg mx-auto pt-16">
          <div className="text-center space-y-2">
             <div className="inline-block px-3 py-1 bg-natural-orange/10 text-natural-orange border border-natural-orange/20 rounded-full text-[10px] font-bold uppercase tracking-widest mb-2">Circle Lobby</div>
             <h2 className="text-4xl font-serif italic font-bold text-natural-dark tracking-tight">Loop: {room.id}</h2>
             <p className="text-natural-text/50 text-sm font-medium italic">Waiting for voice weave...</p>
          </div>

          <div className="bg-white border border-natural-border rounded-[2.5rem] p-6 shadow-xl shadow-natural-dark/5 space-y-4">
            <h3 className="text-[10px] font-bold text-natural-text/40 uppercase tracking-[0.2em] px-2 flex justify-between items-center">
              The Circle <span>{room.players.length}/8</span>
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {room.players.map((p, idx) => (
                <div key={p.userId} className="bg-natural-sidebar p-3 rounded-2xl flex items-center gap-3 border border-natural-border group transition-all hover:bg-white hover:shadow-md">
                  <div className="w-10 h-10 rounded-full bg-natural-olive border-2 border-white flex items-center justify-center font-serif italic text-white text-lg">
                    {p.name[0]}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-bold text-natural-dark truncate">{p.name}</span>
                    <span className="text-[9px] font-bold text-natural-text/40 uppercase tracking-tighter">{idx === 0 ? 'Admin' : 'Speaker'}</span>
                  </div>
                </div>
              ))}
              <div className="p-3 rounded-2xl border-2 border-dashed border-natural-border flex items-center justify-center bg-white/30 text-natural-text/30 cursor-pointer hover:border-natural-terracotta/30 hover:text-natural-terracotta/50 transition-all">
                <Plus size={20} />
              </div>
            </div>
          </div>

          {room.players[0]?.userId === user?.id ? (
            <div className="space-y-6">
              <div className="bg-natural-card border border-natural-border rounded-3xl p-6 space-y-4 shadow-inner">
                <h4 className="text-[9px] font-bold text-natural-text/40 uppercase tracking-widest px-1">Game Difficulty</h4>
                <div className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as const).map((d) => (
                    <button 
                      key={d}
                      onClick={() => setDifficulty(d)}
                      className={`p-3 rounded-2xl text-[10px] font-bold uppercase tracking-widest transition-all ${
                        difficulty === d 
                          ? 'bg-natural-olive text-white shadow-lg shadow-natural-olive/20 ring-4 ring-white/30' 
                          : 'bg-white text-natural-text/40 border border-natural-border hover:border-natural-olive/30'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
                
                <div className="h-px bg-natural-border/50 my-2" />
                
                <div className="grid grid-cols-2 gap-3">
                  <button className="bg-natural-sidebar text-natural-dark/60 p-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest border border-natural-border">8 Rounds</button>
                  <button className="bg-white text-natural-text/40 p-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest border border-natural-border opacity-50 cursor-not-allowed">30 Mins</button>
                </div>
              </div>
              <button onClick={handleStartGame} disabled={room.players.length < 2} className="w-full py-5 bg-natural-terracotta disabled:opacity-50 text-white rounded-[2rem] font-bold uppercase tracking-widest flex items-center justify-center gap-3 transition-all hover:scale-[1.02] active:scale-[0.98] shadow-xl shadow-natural-terracotta/20">
                <Play size={24} fill="currentColor" /> {room.players.length < 2 ? "Waiting for Circle..." : "Weave Legend"}
              </button>
            </div>
          ) : (
             <div className="text-center p-12 bg-white/50 rounded-[2.5rem] border-2 border-dashed border-natural-border shadow-inner">
               <RefreshCw className="animate-spin mx-auto mb-4 text-natural-olive/40" size={32} />
               <p className="text-natural-text/50 font-serif italic text-lg">Awaiting the Loop Master...</p>
             </div>
          )}
        </div>
      )}

      {view === 'game' && room && (
        <GameView 
          room={room} user={user!} isRecording={isRecording} recordingTime={recordingTime} 
          lastSegmentText={lastSegmentText} startRecording={startRecording} stopRecording={stopRecording}
          setLastSegmentText={setLastSegmentText} submitSegment={submitSegment} socket={socket}
          speakSegment={speakSegment}
        />
      )}

      {view === 'results' && (
        <ResultsView room={room!} isFinalizing={isFinalizing} finalData={finalData} handleFinalize={() => handleFinalize()} />
      )}
    </div>
  );
}

function TutorialOverlay({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const steps = [
    {
      title: "Welcome to EchoStory",
      description: "A collaborative voice-first storytelling experience powered by AI.",
      icon: <Sparkles size={40} className="text-natural-orange" />,
    },
    {
      title: "Create a Circle",
      description: "Start a new room and invite your friends. Each friend contributes a voice fragment to the legend.",
      icon: <Users size={40} className="text-natural-olive" />,
    },
    {
      title: "Speak Your Saga",
      description: "When it's your turn, hold the weave button and record your piece of the story for 15-30 seconds.",
      icon: <Mic size={40} className="text-natural-terracotta" />,
    },
    {
      title: "Wait for the Weave",
      description: "After everyone has contributed, the Loop Master finalizes the chronicle, and Gemini crafts a visual storyboard.",
      icon: <BookOpen size={40} className="text-natural-dark" />,
    }
  ];

  const current = steps[step];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-natural-dark/60 backdrop-blur-md">
      <motion.div 
        initial={{ y: 20, opacity: 0 }} 
        animate={{ y: 0, opacity: 1 }}
        className="bg-natural-cream border border-natural-border rounded-[3rem] p-10 max-w-md w-full space-y-8 shadow-2xl relative overflow-hidden"
      >
        <div className="absolute top-0 right-0 p-6">
          <button onClick={onClose} className="text-natural-text/30 hover:text-natural-text transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="space-y-6 text-center">
          <motion.div 
            key={step} 
            initial={{ scale: 0.8, opacity: 0 }} 
            animate={{ scale: 1, opacity: 1 }}
            className="w-20 h-20 bg-white rounded-3xl flex items-center justify-center mx-auto shadow-xl shadow-natural-dark/5"
          >
            {current.icon}
          </motion.div>
          <div className="space-y-2">
            <h2 className="text-3xl font-serif italic font-bold text-natural-dark">{current.title}</h2>
            <p className="text-natural-text/70 text-sm font-medium leading-relaxed italic">{current.description}</p>
          </div>
        </div>

        <div className="space-y-6">
          <div className="flex justify-center gap-2">
            {steps.map((_, i) => (
              <div key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-8 bg-natural-terracotta' : 'w-2 bg-natural-border'}`} />
            ))}
          </div>
          
          <button 
            onClick={() => {
              if (step < steps.length - 1) setStep(step + 1);
              else onClose();
            }}
            className="w-full py-5 bg-natural-olive text-white rounded-[1.5rem] font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 shadow-xl shadow-natural-olive/20 group"
          >
            {step < steps.length - 1 ? (
              <>Continue <ChevronRight size={18} className="group-hover:translate-x-1 transition-transform" /></>
            ) : (
              <>Start Weaving <Sparkles size={18} /></>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function GameView({ room, user, isRecording, recordingTime, lastSegmentText, startRecording, stopRecording, setLastSegmentText, submitSegment, socket, speakSegment }: any) {
  const isMyTurn = room.players[room.currentTurnIndex]?.userId === user?.id;
  const lastPlayer = room.segments.length > 0 ? room.segments[room.segments.length - 1] : null;

  return (
    <div className="min-h-screen flex flex-col md:grid md:grid-cols-12 md:gap-0 bg-natural-cream overflow-hidden">
      {/* Mobile/Sidebar: The Circle */}
      <aside className="hidden md:flex md:col-span-3 border-r border-natural-border p-8 flex-col gap-8 bg-natural-sidebar">
        <div className="flex flex-col gap-4">
          <h2 className="text-[10px] font-bold text-natural-text/40 uppercase tracking-[0.2em]">The Circle ({room.players.length}/8)</h2>
          <div className="space-y-3">
            {room.players.map((p: any, idx: number) => (
              <div key={p.userId} className={`flex items-center gap-3 bg-white p-3 rounded-2xl border transition-all ${idx === room.currentTurnIndex ? 'border-natural-terracotta ring-2 ring-natural-terracotta/10 shadow-lg' : 'border-natural-border'}`}>
                <div className={`w-10 h-10 rounded-full flex items-center justify-center font-serif italic text-white text-lg ${idx === 0 ? 'bg-natural-olive' : 'bg-natural-terracotta'}`}>
                  {p.name[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-natural-dark truncate">{p.name}</p>
                  <p className="text-[9px] text-natural-text/40 uppercase font-bold tracking-tighter">
                    {idx === room.currentTurnIndex ? (idx === user?.id ? 'Your Turn' : 'Speaking...') : (idx === 0 ? 'Admin' : 'Speaker')}
                  </p>
                </div>
                {idx === room.currentTurnIndex && <div className="w-2 h-2 rounded-full bg-natural-orange animate-pulse" />}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-auto p-5 bg-natural-card rounded-3xl border border-natural-border space-y-2">
          <h3 className="text-[9px] font-bold text-natural-text/40 uppercase tracking-widest px-1">Loop State</h3>
          <div className="flex items-center justify-between">
            <code className="text-xl font-mono font-bold text-natural-terracotta">{room.id}</code>
            <button className="text-[9px] font-bold bg-white text-natural-text/60 px-2 py-1 rounded-md border border-natural-border shadow-sm active:scale-95 transition-transform">COPY</button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col md:col-span-6 bg-white relative border-r border-natural-border">
        <header className="flex items-center justify-between p-6 md:px-8 md:py-8 border-b border-natural-border bg-white/80 backdrop-blur-md sticky top-0 z-20">
           <div className="flex flex-col">
              <h2 className="text-xl md:text-2xl font-serif italic font-bold text-natural-dark tracking-tight leading-tight">The Legend of {room.id}</h2>
              <p className="text-[10px] md:text-xs font-medium text-natural-text/40">A collaborative legend in progress...</p>
           </div>
        <div className="text-right flex items-center gap-4">
           <div className="relative w-12 h-12 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90">
                <circle 
                   cx="24" cy="24" r="20" 
                   fill="transparent" 
                   stroke="currentColor" 
                   strokeWidth="4" 
                   className="text-natural-border" 
                />
                <motion.circle 
                   cx="24" cy="24" r="20" 
                   fill="transparent" 
                   stroke="currentColor" 
                   strokeWidth="4" 
                   strokeDasharray={125.6}
                   initial={{ strokeDashoffset: 125.6 }}
                   animate={{ strokeDashoffset: isRecording ? 125.6 * (1 - recordingTime / 30) : 125.6 }}
                   transition={{ ease: "linear", duration: 1 }}
                   className="text-natural-orange" 
                />
              </svg>
              <span className="absolute text-[10px] font-mono font-bold text-natural-dark">{30 - recordingTime}s</span>
           </div>
           <div className="hidden sm:block">
              <span className="text-[9px] block font-bold uppercase text-natural-text/30 tracking-widest">Elapsed Time</span>
              <span className="text-xl font-mono font-bold text-natural-terracotta leading-none">05:42</span>
           </div>
        </div>
        </header>

        <div className="flex-1 overflow-y-auto space-y-8 p-6 md:p-8 pb-32 custom-scrollbar">
           {room.segments.length === 0 && (
             <div className="flex flex-col items-center justify-center py-20 opacity-20 text-center space-y-4">
               <Sparkles size={48} className="text-natural-olive" />
               <p className="text-2xl font-serif italic max-w-sm">The void awaits your first words. Weave the first thread of the legend...</p>
             </div>
           )}
           {room.segments.map((seg: any, i: number) => (
             <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} key={i} className="relative pl-8 group">
                <span className={`absolute left-[-5px] top-1 w-2.5 h-2.5 rounded-full border-4 border-white shadow-sm ring-1 ring-black/5 ${i % 2 === 0 ? 'bg-natural-olive' : 'bg-natural-terracotta'}`} />
                <div className="absolute left-[-1px] top-4 bottom-[-32px] w-0.5 bg-natural-card group-last:hidden" />
                
                <div className="flex items-center justify-between mb-2">
                   <p className="text-[10px] font-bold text-natural-text/40 uppercase tracking-widest">{seg.userName} &mdash; 0:24</p>
                   <button onClick={() => speakSegment(seg.text)} className="p-1.5 rounded-full bg-natural-sidebar text-natural-text/30 hover:text-natural-terracotta hover:shadow-md transition-all opacity-0 group-hover:opacity-100 scale-90 active:scale-100">
                      <Play size={12} fill="currentColor" />
                   </button>
                </div>
                <p className="font-serif text-lg md:text-xl text-natural-dark leading-relaxed italic pr-4">" {seg.text} "</p>
             </motion.div>
           ))}

           {lastPlayer && !isMyTurn && (
             <div className="relative pl-8 pt-4">
               <div className="flex flex-col gap-3">
                 <p className="text-natural-orange text-[10px] font-bold uppercase tracking-[0.2em] animate-pulse">
                   Current Turn: {room.players[room.currentTurnIndex].name} &mdash; recording...
                 </p>
                 <div className="w-full h-12 bg-natural-sidebar rounded-2xl flex items-center gap-1 px-4 border border-natural-border shadow-inner">
                   <div className="h-3 w-1 bg-natural-orange rounded-full animate-bounce [animation-delay:-0.2s]"></div>
                   <div className="h-6 w-1 bg-natural-orange rounded-full animate-bounce [animation-delay:-0.4s]"></div>
                   <div className="h-8 w-1 bg-natural-orange rounded-full animate-bounce"></div>
                   <div className="h-5 w-1 bg-natural-orange rounded-full animate-bounce [animation-delay:-0.1s]"></div>
                   <div className="h-7 w-1 bg-natural-orange rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                   <div className="h-4 w-1 bg-natural-orange rounded-full animate-bounce [animation-delay:-0.5s]"></div>
                   <span className="ml-auto text-xs font-mono font-bold text-natural-orange">00:14 / 00:30</span>
                 </div>
               </div>
             </div>
           )}
        </div>

        {/* Controls Overlay */}
        <div className="fixed md:absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-white via-white/95 to-transparent pt-12 md:px-8 z-30">
          <AnimatePresence mode="wait">
            {isMyTurn ? (
              <motion.div initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 50, opacity: 0 }} className="bg-white border border-natural-border rounded-[2.5rem] p-6 shadow-2xl shadow-natural-dark/10 relative overflow-hidden group">
                <div className="absolute top-0 left-0 right-0 h-1 bg-natural-card">
                  {isRecording && <motion.div className="h-full bg-natural-orange" initial={{ width: 0 }} animate={{ width: `${(recordingTime/30)*100}%` }} transition={{ ease: 'linear', duration: 1 }} />}
                </div>
                
                <div className="relative z-10 space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold flex items-center gap-2 text-xs uppercase tracking-widest text-natural-dark">
                      <Sparkles size={16} className="text-natural-orange" /> Your Turn to Weave
                    </h3>
                    <div className="text-[10px] font-mono font-bold text-natural-text/40">{recordingTime}s / 30s</div>
                  </div>
                  
                  {isRecording ? (
                    <div className="space-y-4">
                      <div className="p-5 bg-natural-sidebar/50 rounded-2xl text-sm italic min-h-[60px] border border-natural-border text-natural-text/60 font-serif shadow-inner">
                        "{lastSegmentText || "Transcribing your fragment..."}"
                      </div>
                      <button onClick={stopRecording} className="w-full py-5 bg-natural-dark text-white rounded-2xl font-bold uppercase tracking-widest flex items-center justify-center gap-3 shadow-xl shadow-natural-dark/20 hover:scale-[1.02] active:scale-95 transition-all">
                        <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse shadow-[0_0_10px_rgba(239,68,68,0.5)]" />
                        Finish & Send to Circle
                      </button>
                    </div>
                  ) : lastSegmentText ? (
                    <div className="space-y-4">
                      <div className="p-5 bg-natural-sidebar rounded-2xl text-lg text-natural-dark border border-natural-border leading-relaxed italic font-serif shadow-inner">
                        "{lastSegmentText}"
                      </div>
                      <div className="flex gap-3">
                        <button onClick={() => setLastSegmentText("")} className="flex-1 py-4 bg-white border border-natural-border rounded-2xl font-bold text-[10px] uppercase tracking-widest hover:bg-natural-sidebar transition-colors">Redo Fragment</button>
                        <button onClick={submitSegment} className="flex-[2] py-4 bg-natural-terracotta text-white rounded-2xl font-bold text-[10px] uppercase tracking-widest shadow-xl shadow-natural-terracotta/20 hover:scale-[1.02] active:scale-95 transition-all">Add to Legend</button>
                      </div>
                    </div>
                  ) : (
                    <button onClick={startRecording} className="w-full py-5 bg-natural-olive text-white rounded-[2rem] font-bold text-[10px] uppercase tracking-[0.2em] flex items-center justify-center gap-3 transition-all hover:scale-[1.02] active:scale-95 shadow-xl shadow-natural-olive/20">
                      <Mic size={24} /> Hold to Weave Fragment
                    </button>
                  )}
                </div>
              </motion.div>
            ) : (
              <div className="flex flex-col items-center gap-3 pb-4">
                 <div className="flex items-center gap-2 px-4 py-2 bg-natural-sidebar border border-natural-border rounded-full shadow-sm text-[10px] font-bold uppercase tracking-[0.2em] text-natural-text/40">
                    <RefreshCw className="animate-spin" size={12} /> Listening to Circle
                 </div>
                 {room.players[0].userId === user?.id && room.segments.length > 2 && (
                   <button onClick={() => socket?.send(JSON.stringify({ type: "END_GAME" }))} className="text-[10px] uppercase tracking-[0.3em] font-black text-natural-terracotta/60 hover:text-natural-terracotta hover:scale-105 transition-all">Complete the Chronicle</button>
                 )}
              </div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Settings Panel (Desktop Only) */}
      <aside className="hidden md:flex md:col-span-3 p-8 bg-natural-sidebar border-l border-natural-border flex-col gap-8 overflow-y-auto">
        <div className="p-6 bg-white rounded-[2rem] border border-natural-border shadow-md space-y-6">
          <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-natural-text/40">Loop Settings</h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-natural-card">
              <span className="text-xs font-bold text-natural-text/60">Duration</span>
              <span className="text-xs font-black text-natural-olive">30 Mins</span>
            </div>
            <div className="flex justify-between items-center pb-3 border-b border-natural-card">
              <span className="text-xs font-bold text-natural-text/60">Max Turn</span>
              <span className="text-xs font-black text-natural-olive">30 Secs</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold text-natural-text/60">AI Weaving</span>
              <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[9px] font-black rounded-md">ACTIVE</span>
            </div>
          </div>
        </div>

        <div className="p-6 bg-natural-olive rounded-[2rem] text-white shadow-xl shadow-natural-olive/20 space-y-4">
           <div className="space-y-1">
             <h3 className="text-[10px] font-bold uppercase tracking-widest opacity-70">Saga Secured</h3>
             <p className="text-sm font-serif italic">Your voice is woven temporarily for your circle. No permanent storage.</p>
           </div>
           <div className="h-px bg-white/10" />
           <div className="flex flex-col gap-2">
             <div className="flex items-center gap-3">
               <span className="text-[10px] font-bold tracking-widest opacity-60">Woven by Gemini Flash</span>
             </div>
             <div className="pt-2 space-y-1">
               <p className="text-[10px] font-bold uppercase tracking-widest opacity-40">Built by</p>
               <a href="https://harishkotra.me" target="_blank" rel="noopener noreferrer" className="text-xs font-serif italic hover:underline decoration-white/30">Harish Kotra</a>
             </div>
             <div className="pt-1">
               <a href="https://dailybuild.xyz" target="_blank" rel="noopener noreferrer" className="text-[9px] font-bold uppercase tracking-widest opacity-60 hover:opacity-100 transition-opacity">Checkout my other builds</a>
             </div>
           </div>
        </div>
      </aside>
    </div>
  );
}

function ResultsView({ room, isFinalizing, finalData, handleFinalize }: any) {
  return (
    <div className="min-h-screen bg-natural-cream text-natural-text p-6 pb-24 max-w-lg mx-auto overflow-y-auto custom-scrollbar">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-10">
        <div className="text-center space-y-2 mt-8">
           <div className="inline-block px-4 py-1 bg-natural-olive/10 text-natural-olive border border-natural-olive/20 rounded-full text-[10px] font-bold uppercase tracking-[0.3em]">The Chronicle is Cast</div>
           <h2 className="text-4xl font-serif italic font-bold text-natural-dark tracking-tight">The Final Saga</h2>
        </div>

        {isFinalizing ? (
          <div className="py-24 text-center space-y-8 flex flex-col items-center">
            <div className="relative w-20 h-20 flex items-center justify-center">
               <div className="absolute inset-0 border-4 border-natural-olive/10 rounded-full" />
               <RefreshCw className="animate-spin text-natural-olive" size={40} />
            </div>
            <div className="space-y-3">
               <p className="text-xl font-serif italic text-natural-text animate-pulse">Gemini is weaving your legend...</p>
               <p className="text-[10px] text-natural-text/40 uppercase tracking-[0.2em] font-bold">Assembling Visuals & Summary</p>
            </div>
          </div>
        ) : finalData ? (
          <motion.div initial={{ scale: 0.98, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="space-y-12">
            <div className="relative aspect-[3/4] rounded-[3rem] overflow-hidden border-4 border-white shadow-2xl shadow-natural-dark/20 group">
               <img src={finalData.posterUrl} alt="Poster" className="w-full h-full object-cover transition-transform duration-[2000ms] group-hover:scale-110" referrerPolicy="no-referrer" />
               <div className="absolute inset-0 bg-gradient-to-t from-natural-dark via-transparent h-1/2 bottom-0" />
               <div className="absolute bottom-0 p-8 space-y-2">
                  <p className="text-[10px] font-black text-natural-orange tracking-[0.4em] uppercase">Original Katha</p>
                  <h3 className="text-4xl font-black italic uppercase font-serif tracking-tight leading-[0.8] text-white underline decoration-natural-terracotta/50 underline-offset-8">
                    {room?.id}
                  </h3>
               </div>
            </div>

            <div className="bg-white border border-natural-border rounded-[2.5rem] p-8 relative overflow-hidden shadow-xl shadow-natural-dark/5">
               <div className="absolute top-0 right-0 p-6 opacity-[0.03] text-natural-olive">
                  <Sparkles size={64} />
               </div>
               <h4 className="text-[10px] font-black text-natural-terracotta uppercase tracking-[0.25em] mb-4 flex items-center gap-2">
                 <div className="w-4 h-[1px] bg-natural-terracotta/40" /> THE CHRONICLE
               </h4>
               <p className="text-natural-text font-serif italic text-xl leading-relaxed">
                 "{finalData.synopsis}"
               </p>
            </div>

            <div className="space-y-6">
              <h4 className="font-bold text-[10px] uppercase tracking-[0.3em] text-natural-text/30 px-3">Visual Fragments</h4>
              <div className="grid grid-cols-2 gap-4">
                {finalData.storyboard.map((p: string, i: number) => (
                  <div key={i} className="bg-white border border-natural-border rounded-3xl p-6 space-y-4 shadow-sm hover:shadow-md transition-shadow group">
                     <span className="text-[10px] font-black bg-natural-card text-natural-text/40 px-3 py-1 rounded-full group-hover:bg-natural-terracotta group-hover:text-white transition-colors">Fragment {i+1}</span>
                     <p className="text-[12px] text-natural-text/70 leading-relaxed italic font-serif line-clamp-4">"{p}"</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-4">
              <button onClick={() => window.location.reload()} className="flex-1 py-6 bg-natural-dark text-white rounded-[2rem] font-bold text-xs uppercase tracking-[0.2em] shadow-2xl shadow-natural-dark/20 hover:scale-[1.02] active:scale-95 transition-all">
                Begin New Adventure
              </button>
              <button 
                onClick={() => {
                  const text = `Check out our generated story from EchoStory! "${finalData.synopsis}"`;
                  if (navigator.share) {
                    navigator.share({ title: 'EchoStory Saga', text, url: window.location.href });
                  } else {
                    navigator.clipboard.writeText(`${text}\n${window.location.href}`);
                    alert("Share link copied to clipboard!");
                  }
                }}
                className="p-6 bg-white border-2 border-natural-border text-natural-dark rounded-[2rem] hover:bg-natural-sidebar transition-colors"
              >
                <Share2 size={24} />
              </button>
            </div>
          </motion.div>
        ) : (
          <div className="text-center py-24 text-natural-terracotta space-y-6 bg-white border border-natural-border rounded-[2.5rem] shadow-inner">
             <div className="w-16 h-16 bg-natural-terracotta/10 rounded-full flex items-center justify-center mx-auto mb-2">
                <RefreshCw size={32} className="opacity-40" />
             </div>
             <div className="space-y-1">
               <p className="font-serif italic text-xl">The weave was interrupted.</p>
               <p className="text-xs uppercase font-bold tracking-widest opacity-40">Connection lost with the loop</p>
             </div>
             <button onClick={handleFinalize} className="text-[10px] font-black uppercase tracking-[0.2em] bg-natural-terracotta text-white px-6 py-3 rounded-full shadow-lg shadow-natural-terracotta/20 hover:scale-110 active:scale-95 transition-all">Reconnect to Saga</button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
