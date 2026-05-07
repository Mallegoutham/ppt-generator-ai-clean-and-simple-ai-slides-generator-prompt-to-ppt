/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { 
  Send, 
  Image as ImageIcon, 
  Download, 
  RefreshCw, 
  Shield, 
  GraduationCap, 
  Info,
  ChevronRight,
  Sparkles,
  Layout,
  FileText,
  Maximize2,
  Folder,
  Plus,
  Trash2,
  Archive,
  Menu,
  X,
  Check,
  LogOut,
  LogIn,
  User as UserIcon,
  Palette,
  Zap,
  BookOpen,
  Cpu,
  Moon,
  Sun
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getAssistantResponse, generateImage } from './services/gemini';
import { generatePPTX } from './lib/pptxGenerator';
import { generatePDF } from './lib/pdfGenerator';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  doc, 
  setDoc, 
  onSnapshot, 
  collection, 
  query, 
  where, 
  deleteDoc, 
  updateDoc, 
  arrayUnion, 
  arrayRemove,
  User,
  isFirebaseConfigured
} from './services/firebase';

declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

interface GeneratedImage {
  id: string;
  url: string;
  title?: string;
  slideContent?: string;
  layout?: "image-right" | "image-left" | "image-top" | "image-bottom" | "full-image";
}

interface Project {
  id: string;
  name: string;
  images: GeneratedImage[];
  createdAt: number;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  topic?: string;
  theme?: string;
  images?: GeneratedImage[];
  suggestions?: string[];
  isAppropriate?: boolean;
}

const BackgroundElements = () => (
  <>
    {/* Background Video */}
    <video
      autoPlay
      muted
      loop
      playsInline
      className="fixed top-0 left-0 w-[100vw] h-[100vh] object-cover -z-1"
    >
      <source src="https://drive.google.com/uc?export=download&id=1vXhIaFTJLcJwoHZ3imyv-1bFf0zNuRqR" type="video/mp4" />
    </video>

    {/* Dark semi-transparent overlay */}
    <div className="fixed inset-0 bg-[rgba(10,5,30,0.62)] z-0" />
  </>
);

export default function App() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'assistant',
      content: "👋 Welcome to RogImg.ai — your intelligent academic assistant for professional PowerPoint presentations!\n\nI help you structure your slides and generate unique educational visuals for any topic. Just enter a subject, and I'll create a complete presentation outline with custom image concepts for each slide.\n\nWhat academic topic should we work on today? 🎓"
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [user, setUser] = useState<any | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [pendingTopic, setPendingTopic] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('rog-img-dark-mode');
    return saved ? JSON.parse(saved) : false;
  });
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Dark Mode Persistence
  useEffect(() => {
    localStorage.setItem('rog-img-dark-mode', JSON.stringify(isDarkMode));
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Auth State Listener
  useEffect(() => {
    if (!isFirebaseConfigured) {
      // Check for existing demo session
      const savedGuest = localStorage.getItem('rog-img-guest');
      if (savedGuest) {
        setUser(JSON.parse(savedGuest));
        setIsDemoMode(true);
      }
      return;
    }
    
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsDemoMode(false);
      if (!currentUser) {
        setProjects([]);
        setActiveProjectId(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Project Persistence (Hybrid: Firestore or LocalStorage)
  useEffect(() => {
    if (!user) return;

    if (isFirebaseConfigured && !isDemoMode) {
      // Real Firebase Sync
      const q = query(collection(db, "projects"), where("userId", "==", user.uid));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const projectsData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Project[];
        setProjects(projectsData.sort((a, b) => b.createdAt - a.createdAt));
      });
      return () => unsubscribe();
    } else {
      // Demo Mode / LocalStorage Sync
      const saved = localStorage.getItem(`rog-img-projects-${user.uid}`);
      if (saved) {
        setProjects(JSON.parse(saved));
      } else {
        setProjects([]);
      }
    }
  }, [user, isDemoMode]);

  // Save Local Projects in Demo Mode
  useEffect(() => {
    if (user && isDemoMode) {
      localStorage.setItem(`rog-img-projects-${user.uid}`, JSON.stringify(projects));
    }
  }, [projects, user, isDemoMode]);

  useEffect(() => {
    const checkApiKey = async () => {
      if (window.aistudio && typeof window.aistudio.hasSelectedApiKey === 'function') {
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setHasApiKey(hasKey);
      }
    };
    checkApiKey();
  }, []);

  const handleOpenKeySelector = async () => {
    if (window.aistudio && typeof window.aistudio.openSelectKey === 'function') {
      await window.aistudio.openSelectKey();
      setHasApiKey(true);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleLogin = async () => {
    if (!isFirebaseConfigured || !auth) {
      handleDemoLogin();
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      console.error("Firebase Login Error:", error.code, error.message);
      
      let message = "Login failed. Falling back to Demo Mode.";
      
      if (error.code === 'auth/configuration-not-found') {
        message = "Firebase 'Google' sign-in is not enabled. Please enable it in your Firebase Console (Authentication > Sign-in method).";
      } else if (error.code === 'auth/invalid-api-key') {
        message = "The Firebase API key provided is invalid. Please check your environment variables.";
      } else if (error.code === 'auth/popup-blocked') {
        message = "The login popup was blocked by your browser. Please allow popups for this site.";
      } else if (error.code === 'auth/unauthorized-domain') {
        const currentDomain = window.location.hostname;
        message = `This domain (${currentDomain}) is not authorized for Firebase login.\n\nPlease add it to 'Authorized domains' in your Firebase Console:\n1. Go to Authentication > Settings > Authorized domains\n2. Click 'Add domain'\n3. Paste: ${currentDomain}\n\nFalling back to Demo Mode.`;
      }
      
      alert(message);
      handleDemoLogin(); // Fallback to demo if real login fails
    }
  };

  const handleDemoLogin = () => {
    const guestUser = {
      uid: 'guest-' + Math.random().toString(36).substring(7),
      displayName: 'Guest Student',
      photoURL: 'https://api.dicebear.com/7.x/avataaars/svg?seed=guest',
      email: 'guest@university.edu'
    };
    setUser(guestUser);
    setIsDemoMode(true);
    localStorage.setItem('rog-img-guest', JSON.stringify(guestUser));
  };

  const handleLogout = async () => {
    if (isDemoMode) {
      setUser(null);
      setIsDemoMode(false);
      localStorage.removeItem('rog-img-guest');
      return;
    }
    if (!isFirebaseConfigured) return;
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim() || !user) return;
    
    const projectId = Date.now().toString();
    const newProject = {
      id: projectId,
      name: newProjectName.trim(),
      images: [],
      createdAt: Date.now(),
      userId: user.uid
    };

    if (isFirebaseConfigured && !isDemoMode) {
      try {
        const { id, ...projectData } = newProject;
        await setDoc(doc(db, "projects", projectId), projectData);
      } catch (error) {
        console.error("Error creating project:", error);
      }
    } else {
      setProjects(prev => [newProject, ...prev]);
    }
    
    setNewProjectName('');
    setShowProjectModal(false);
    setActiveProjectId(projectId);
  };

  const handleDeleteProject = async (id: string) => {
    if (isFirebaseConfigured && !isDemoMode) {
      try {
        await deleteDoc(doc(db, "projects", id));
      } catch (error) {
        console.error("Error deleting project:", error);
      }
    } else {
      setProjects(prev => prev.filter(p => p.id !== id));
    }
    if (activeProjectId === id) setActiveProjectId(null);
  };

  const handleSaveImageToProject = async (image: GeneratedImage, projectId: string) => {
    if (!user) return;
    
    if (isFirebaseConfigured && !isDemoMode) {
      try {
        const projectRef = doc(db, "projects", projectId);
        await updateDoc(projectRef, {
          images: arrayUnion(image)
        });
      } catch (error) {
        console.error("Error saving image:", error);
      }
    } else {
      setProjects(prev => prev.map(p => {
        if (p.id === projectId) {
          if (p.images.some(img => img.id === image.id)) return p;
          return { ...p, images: [...p.images, image] };
        }
        return p;
      }));
    }
  };

  const handleRemoveImageFromProject = async (imageId: string, projectId: string) => {
    if (!user) return;
    
    if (isFirebaseConfigured && !isDemoMode) {
      try {
        const project = projects.find(p => p.id === projectId);
        const imageToRemove = project?.images.find(img => img.id === imageId);
        if (imageToRemove) {
          await updateDoc(doc(db, "projects", projectId), {
            images: arrayRemove(imageToRemove)
          });
        }
      } catch (error) {
        console.error("Error removing image:", error);
      }
    } else {
      setProjects(prev => prev.map(p => {
        if (p.id === projectId) {
          return { ...p, images: p.images.filter(img => img.id !== imageId) };
        }
        return p;
      }));
    }
  };

  const handleSend = async (text: string = input, selectedTheme?: string) => {
    const messageText = text || input;
    if (!messageText.trim() && !selectedTheme) return;

    // Check for creator query first to bypass theme selection
    const lowerText = messageText.toLowerCase();
    if (lowerText.includes("creator") || lowerText.includes("who made you") || lowerText.includes("who created you")) {
      const userMsg: Message = { id: Date.now().toString(), role: 'user', content: messageText };
      setMessages(prev => [...prev, userMsg]);
      setIsLoading(true);
      try {
        const response = await getAssistantResponse([{ role: 'user', content: messageText }]);
        const assistantMsg: Message = { 
          id: (Date.now() + 1).toString(), 
          role: 'assistant', 
          content: response.text,
          suggestions: response.suggestions
        };
        setMessages(prev => [...prev, assistantMsg]);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
        setInput('');
      }
      return;
    }

    // If no theme selected and it's a new topic, ask for theme
    if (!selectedTheme && !pendingTopic) {
      setPendingTopic(messageText);
      const userMsg: Message = { id: Date.now().toString(), role: 'user', content: messageText };
      const assistantMsg: Message = { 
        id: (Date.now() + 1).toString(), 
        role: 'assistant', 
        content: `Great topic! Which type of theme would you prefer for **${messageText}**? This will determine the fonts and colors of your presentation.` 
      };
      setMessages(prev => [...prev, userMsg, assistantMsg]);
      setInput('');
      return;
    }

    const finalTopic = pendingTopic || messageText;
    const finalTheme = selectedTheme || "Modern";
    
    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: selectedTheme ? `I prefer the ${selectedTheme} theme.` : messageText
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);
    setPendingTopic(null);

    try {
      const chatHistory = messages.concat(userMessage).map(m => ({
        role: m.role,
        content: m.content
      }));

      // Add theme context to the prompt
      chatHistory[chatHistory.length - 1].content += ` (Please use the ${finalTheme} theme for this presentation)`;

      const response = await getAssistantResponse(chatHistory);
      
      let generatedImages: GeneratedImage[] = [];
      if (response.action === 'generate_image' && response.imagePrompts && response.imagePrompts.length > 0) {
        // Optimization: Generate main image URL once if needed
        const mainImageUrl = response.mainTopicPrompt ? await generateImage(response.mainTopicPrompt) : null;
        
        // Add a Thank You slide prompt to the end
        const finalImagePrompts = [...response.imagePrompts];
        finalImagePrompts.push({
          title: "Conclusion & Thank You",
          prompt: `Thank you slide for cinematic presentation on ${finalTopic}, floating 3D geometric orb with "Thank You" text, glowing light rays, futuristic minimal infographic background, premium aesthetic, 8k resolution`,
          slideContent: "Thank you for your attention!\nQuestions or feedback?\nCreated with RogImg.ai Cinematic Studio",
          layout: "image-top"
        } as any);

        // Parallelize image generation for speed
        const generatedImagesList: GeneratedImage[] = await Promise.all(
          finalImagePrompts.map(async (imgConfig, i) => {
            const refinedPrompt = `${imgConfig.prompt}: cinematic infographic diagram, high-impact 3D vector illustration, minimal deep space background, futuristic tech aesthetic, electric blue and vivid violet accents, photorealistic depth, 8k resolution`;
            
            let imageUrl = "";
            let retries = 3;
            while (retries > 0) {
              try {
                imageUrl = imgConfig.useMainImage && mainImageUrl 
                  ? mainImageUrl 
                  : await generateImage(refinedPrompt);
                break;
              } catch (err: any) {
                if (err.message?.includes("429") || err.message?.includes("quota")) {
                  // Exponential backoff for parallel retries
                  await new Promise(resolve => setTimeout(resolve, Math.pow(2, 4 - retries) * 1000 + Math.random() * 1000));
                  retries--;
                } else {
                  console.error("Image generation failed:", err);
                  break; 
                }
              }
            }

            if (!imageUrl) {
              imageUrl = `https://picsum.photos/seed/${encodeURIComponent(finalTopic + i)}/1024/768?blur=1`;
            }

            return { 
              id: Math.random().toString(36).substring(7),
              url: imageUrl, 
              title: imgConfig.title,
              slideContent: imgConfig.slideContent,
              layout: imgConfig.layout
            };
          })
        );
        
        generatedImages = generatedImagesList;
      }

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response.text,
        topic: response.mainTopicPrompt?.split(' educational')[0] || finalTopic,
        theme: response.theme || finalTheme,
        images: generatedImages.length > 0 ? generatedImages : undefined,
        suggestions: response.suggestions,
        isAppropriate: !response.text.includes('🛡️')
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      console.error("Error in handleSend:", error);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        content: "I'm sorry, I encountered an error while processing your request. Please try again."
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadPDF = async (message: Message) => {
    if (!message.images || message.images.length === 0 || isDownloading) return;
    
    setIsDownloading(true);
    try {
      const slides = message.images.map(img => ({
        title: img.title || 'Slide',
        bulletPoints: img.slideContent ? img.slideContent.split('\n').filter(p => p.trim()) : [],
        imageUrl: img.url
      }));

      await generatePDF(message.topic || 'Academic', slides, (message.theme as any) || 'Cinematic');
    } catch (error) {
      console.error("Error downloading PDF:", error);
      alert("Failed to generate PDF. Please check your connection and try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSuggestionClick = (suggestion: string) => {
    handleSend(suggestion);
  };

  return (
    <div className="min-h-screen text-white font-sans flex flex-col md:flex-row overflow-hidden selection:bg-cinematic-violet/30 relative z-10">
      <BackgroundElements />
      
      {/* Sidebar for Projects */}
      <AnimatePresence>
        {(isSidebarOpen || window.innerWidth >= 768) && (
          <motion.aside
            initial={{ x: -300, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -300, opacity: 0 }}
            className={`fixed md:relative z-30 w-72 h-full bg-black/40 backdrop-blur-3xl border-r border-white/5 flex flex-col transition-all duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
          >
            <div className="p-6 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-cinematic-violet" />
                <h2 className="font-bold text-lg tracking-tight">My Projects</h2>
              </div>
              <button 
                onClick={() => setShowProjectModal(true)}
                className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-white/70 hover:text-white"
                title="New Project"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              <button
                onClick={() => setActiveProjectId(null)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${activeProjectId === null ? 'bg-white/10 text-cinematic-violet shadow-lg shadow-cinematic-violet/5 border border-white/10' : 'text-white/40 hover:bg-white/5 hover:text-white/70'}`}
              >
                <Sparkles className={`w-4 h-4 ${activeProjectId === null ? 'text-cinematic-violet' : 'text-white/30'}`} />
                New Studio Chat
              </button>

              <div className="pt-4 pb-2">
                <p className="px-4 text-[10px] font-bold text-white/20 uppercase tracking-widest mb-3">Saved Vaults</p>
                {projects.length === 0 ? (
                  <div className="px-4 py-8 text-center glass rounded-2xl border-dashed border-white/5">
                    <Folder className="w-8 h-8 text-white/5 mx-auto mb-2" />
                    <p className="text-[10px] text-white/20">Project folders will appear here.</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {projects.map(project => (
                      <div key={project.id} className="group relative">
                        <button
                          onClick={() => setActiveProjectId(project.id)}
                          className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-all ${activeProjectId === project.id ? 'bg-gradient-to-r from-cinematic-violet/10 to-cinematic-blue/10 text-white border border-cinematic-violet/20' : 'text-white/40 hover:bg-white/5 hover:text-white/70'}`}
                        >
                          <div className="flex items-center gap-3 truncate">
                            <Folder className={`w-4 h-4 flex-shrink-0 ${activeProjectId === project.id ? 'text-cinematic-violet' : 'text-white/20'}`} />
                            <span className="truncate">{project.name}</span>
                          </div>
                          <span className="text-[9px] bg-white/5 px-2 py-0.5 rounded-full border border-white/10 font-bold">{project.images.length}</span>
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); handleDeleteProject(project.id); }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2 opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 transition-all"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-white/5 bg-transparent">
              {user ? (
                <div className="flex items-center gap-3 px-2">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cinematic-blue to-cinematic-violet p-[1px]">
                    <img 
                      src={user.photoURL || ''} 
                      alt={user.displayName || 'User'} 
                      className="w-full h-full rounded-full bg-black/40"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[11px] font-bold text-white/90 truncate">{user.displayName}</p>
                      {isDemoMode && <span className="text-[7px] bg-cinematic-violet/20 text-cinematic-violet px-1 rounded-sm font-bold uppercase tracking-tighter">Demo</span>}
                    </div>
                    <button 
                      onClick={handleLogout}
                      className="text-[9px] text-white/30 hover:text-red-400 font-bold uppercase tracking-widest transition-colors flex items-center gap-1 mt-0.5"
                    >
                      <LogOut className="w-2.5 h-2.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <button 
                    onClick={handleLogin}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-cinematic-blue to-cinematic-violet text-white rounded-xl text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-all shadow-lg shadow-cinematic-blue/10"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Connect Studio
                  </button>
                </div>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <motion.div 
        layout
        className="flex-1 flex flex-col h-screen overflow-hidden relative z-10"
      >
        {/* Mobile Sidebar Toggle */}
        <button 
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="md:hidden fixed bottom-24 right-6 z-50 p-4 bg-gradient-to-r from-cinematic-blue to-cinematic-violet text-white rounded-full shadow-2xl"
        >
          {isSidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>

        {/* Header */}
        <header className="h-24 flex items-center justify-center border-b border-white/5 shrink-0 relative z-20 transition-all px-4">
          <h1 className="font-bold text-3xl tracking-tighter text-white font-sans drop-shadow-[0_0_10px_rgba(107,33,255,0.4)]">
            RogImg.ai
          </h1>
        </header>

        {/* Main Chat Area or Project Gallery */}
        <main className="flex-1 w-full mx-auto flex flex-col overflow-hidden relative z-10">
          {activeProjectId ? (
            <div className="flex-1 overflow-y-auto p-6 md:p-12">
              <div className="max-w-6xl mx-auto">
                <div className="flex items-center justify-between mb-12">
                  <div>
                    <h2 className="text-4xl md:text-5xl font-bold text-white tracking-tighter">Project Vault</h2>
                    <p className="text-[10px] text-white/30 uppercase tracking-[0.4em] font-bold mt-4">Curated Assets for Cinematic Impact</p>
                  </div>
                  <button 
                    onClick={() => setActiveProjectId(null)}
                    className="flex items-center gap-2 px-6 py-2.5 bg-white/5 backdrop-blur-xl hover:bg-white/10 rounded-xl text-[10px] font-bold transition-all text-cinematic-violet border border-white/5 uppercase tracking-widest"
                  >
                    <Sparkles className="w-4 h-4" />
                    Enter Studio
                  </button>
                </div>

                {projects.find(p => p.id === activeProjectId)?.images.length === 0 ? (
                  <div className="text-center py-24 glass rounded-[40px] border border-dashed border-white/5">
                    <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-6">
                      <ImageIcon className="w-10 h-10 text-white/10" />
                    </div>
                    <h3 className="text-xl font-bold text-white/20 tracking-tight">Vault Empty</h3>
                    <p className="text-[10px] text-white/10 max-w-xs mx-auto mt-3 uppercase tracking-widest leading-loose">Populate this folder by saving generated assets in the studio mode.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                    {projects.find(p => p.id === activeProjectId)?.images.map((img, idx) => (
                      <motion.div 
                        key={img.id}
                        initial={{ opacity: 0, scale: 0.9, y: 30 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ delay: idx * 0.05, type: "spring", stiffness: 100 }}
                        className="bg-white/5 backdrop-blur-[12px] rounded-[16px] overflow-hidden shadow-2xl hover:-translate-y-2 transition-all duration-500 group border border-white/5 hover:border-cinematic-violet/30"
                      >
                        <div className="relative aspect-[4/3] overflow-hidden">
                          <img src={img.url} alt={img.title} className="w-full h-full object-cover transition-all duration-700 scale-100 group-hover:scale-110 filter brightness-90 group-hover:brightness-110" />
                          <div className="absolute inset-0 bg-gradient-to-t from-cinematic-bg via-transparent to-transparent opacity-80" />
                          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 backdrop-blur-[3px] bg-black/20">
                            <a href={img.url} download className="p-4 bg-white text-cinematic-bg rounded-2xl hover:bg-cinematic-violet transition-all transform hover:scale-110"><Download className="w-5 h-5" /></a>
                            <button 
                              onClick={() => handleRemoveImageFromProject(img.id, activeProjectId)}
                              className="p-4 bg-white/10 text-white rounded-2xl hover:bg-red-500 transition-all transform hover:scale-110 backdrop-blur-md border border-white/10"
                            >
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </div>
                        </div>
                        <div className="p-6">
                          <h4 className="font-bold text-sm text-white tracking-tight truncate group-hover:text-cinematic-violet transition-all">{img.title || 'Untitled Archive'}</h4>
                          {img.slideContent && (
                            <div className="mt-4 space-y-2.5 opacity-40 group-hover:opacity-100 transition-opacity">
                              {img.slideContent.split('\n').filter(p => p.trim()).slice(0, 2).map((point, i) => (
                                <p key={i} className="text-[10px] text-white/60 line-clamp-1 flex gap-2 items-center font-medium">
                                  <span className="w-1 h-1 bg-cinematic-violet rounded-full shadow-[0_0_8px_rgba(107,33,255,1)]" />
                                  {point}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 md:p-12 flex flex-col gap-10 scroll-smooth">
              <AnimatePresence initial={false}>
                {messages.map((message) => (
                  <motion.div
                    key={message.id}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className={`max-w-[90%] md:max-w-[80%] flex flex-col gap-4 ${message.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div 
                        className={`px-8 py-5 rounded-[16px] text-sm md:text-base leading-relaxed shadow-2xl relative overflow-hidden group backdrop-blur-[12px] border border-white/[0.09] transition-all duration-500 ${
                          message.role === 'user' 
                            ? 'bg-white/[0.06] text-white font-medium' 
                            : 'bg-white/[0.06] text-cinematic-text'
                        }`}
                      >
                        {message.role === 'assistant' && (
                          <div className="absolute top-0 right-0 p-4 opacity-5">
                            <Sparkles className="w-16 h-16" />
                          </div>
                        )}
                        <div className="whitespace-pre-wrap relative z-10">{message.content}</div>
                      </div>

                      {message.images && message.images.length > 0 && (
                        <div className="w-full space-y-12 mt-6">
                          <div className="bg-white/5 backdrop-blur-xl border-cinematic-violet/30 rounded-[32px] p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl ring-1 ring-white/10">
                            <div className="flex items-center gap-5">
                              <div className="p-4 bg-gradient-to-br from-cinematic-blue to-cinematic-violet rounded-2xl text-white shadow-lg">
                                <FileText className="w-6 h-6" />
                              </div>
                              <div>
                                <h4 className="text-lg font-bold text-white tracking-tight">Presentation Package Ready</h4>
                                <p className="text-[11px] text-cinematic-violet uppercase tracking-widest font-bold mt-1">Cinematic 3D Export • {message.images.length} High-Impact Slides</p>
                              </div>
                            </div>
                            <div className="flex gap-3 w-full md:w-auto">
                              <button
                                onClick={() => handleDownloadPDF(message)}
                                disabled={isDownloading}
                                className={`flex items-center gap-3 px-8 py-4 bg-white text-cinematic-bg rounded-[20px] text-xs font-bold uppercase tracking-widest hover:bg-cinematic-blue transition-all shadow-xl w-full md:w-auto justify-center group ${isDownloading ? 'opacity-70 cursor-not-allowed' : ''}`}
                              >
                                {isDownloading ? (
                                  <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                  <FileText className="w-4 h-4 group-hover:scale-110 transition-transform" />
                                )}
                                {isDownloading ? 'Synthesizing...' : 'Export PDF'}
                              </button>
                            </div>
                          </div>
                          
                          <div className={`grid gap-10 w-full ${message.images.length > 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                          {message.images.map((img, index) => (
                            <motion.div 
                              key={img.id}
                              initial={{ scale: 0.9, opacity: 0, y: 40 }}
                              animate={{ scale: 1, opacity: 1, y: 0 }}
                              transition={{ delay: index * 0.1, type: "spring", stiffness: 80 }}
                              className="bg-white/5 backdrop-blur-xl rounded-[16px] overflow-hidden shadow-2xl flex flex-col group border border-white/5 hover:border-cinematic-violet/30 transition-all duration-500"
                            >
                              <div className="relative group/img overflow-hidden">
                                <img 
                                  src={img.url} 
                                  alt={img.title || "Academic visual"} 
                                  className="w-full h-auto object-cover aspect-video bg-white/5 transition-all duration-700 group-hover:scale-105"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    const target = e.target as HTMLImageElement;
                                    target.src = `https://picsum.photos/seed/${encodeURIComponent(img.title || 'academic')}/800/600?blur=2`;
                                  }}
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-4 backdrop-blur-sm">
                                  <div className="relative group/save">
                                    <button 
                                      className="p-4 bg-white text-cinematic-bg rounded-2xl hover:bg-cinematic-violet transition-all transform hover:scale-110"
                                      title="Save to Vault"
                                    >
                                      <Folder className="w-5 h-5" />
                                    </button>
                                    <div className="absolute bottom-full right-0 mb-3 w-48 glass-dark p-2 rounded-2xl border border-white/10 shadow-2xl opacity-0 invisible group-hover/save:opacity-100 group-hover/save:visible transition-all z-30">
                                      <p className="px-3 py-2 text-[9px] uppercase tracking-widest font-bold text-white/30 border-b border-white/5 mb-1">Select Vault</p>
                                      <div className="max-h-40 overflow-y-auto custom-scrollbar">
                                        {!user ? (
                                          <button 
                                            onClick={handleLogin}
                                            className="w-full text-left px-3 py-2 text-xs text-cinematic-violet hover:bg-white/10 rounded-xl flex items-center gap-2"
                                          >
                                            <LogIn className="w-3 h-3" />
                                            Sign in to Save
                                          </button>
                                        ) : projects.length === 0 ? (
                                          <button 
                                            onClick={() => setShowProjectModal(true)}
                                            className="w-full text-left px-3 py-2 text-xs text-cinematic-violet hover:bg-white/10 rounded-xl flex items-center gap-2"
                                          >
                                            <Plus className="w-3 h-3" />
                                            Create Vault
                                          </button>
                                        ) : (
                                          projects.map(p => (
                                            <button
                                              key={p.id}
                                              onClick={() => handleSaveImageToProject(img, p.id)}
                                              className="w-full text-left px-3 py-2 text-xs text-white/70 hover:bg-white/10 hover:text-cinematic-violet rounded-xl flex items-center justify-between group/item"
                                            >
                                              <span className="truncate">{p.name}</span>
                                              {p.images.some(i => i.id === img.id) && <Check className="w-3 h-3 text-cinematic-violet shadow-[0_0_8px_rgba(123,47,255,0.5)]" />}
                                            </button>
                                          ))
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                                <div className="absolute top-4 left-4">
                                  <div className="px-3 py-1 glass rounded-full text-[9px] font-bold text-white/50 uppercase tracking-widest border-white/10">
                                    Slide {index + 1}
                                  </div>
                                </div>
                              </div>
                              <div className="p-8">
                                <h4 className="font-bold text-lg text-white tracking-tight group-hover:text-cinematic-violet transition-all">{img.title}</h4>
                                {img.slideContent && (
                                  <div className="mt-6 space-y-3">
                                    {img.slideContent.split('\n').filter(p => p.trim()).map((point, i) => (
                                      <p key={i} className="text-xs text-white/50 leading-relaxed flex gap-3 group-hover:text-white/70 transition-colors">
                                        <span className="mt-1.5 w-1.5 h-1.5 bg-gradient-to-br from-cinematic-blue to-cinematic-violet rounded-full flex-shrink-0 shadow-[0_0_10px_rgba(107,33,255,0.5)]" />
                                        {point}
                                      </p>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </motion.div>
                          ))}
                          </div>
                        </div>
                      )}

                      {message.suggestions && message.suggestions.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-4">
                          {message.suggestions.map((suggestion, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleSuggestionClick(suggestion)}
                              className="px-5 py-2.5 bg-white/5 backdrop-blur-xl hover:bg-white/10 rounded-full text-[10px] font-bold text-cinematic-violet border border-white/5 transition-all uppercase tracking-widest"
                            >
                              <Sparkles className="w-3.5 h-3.5 mr-2 inline" />
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              
              {isLoading && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex justify-start"
                >
                  <div className="bg-white/5 backdrop-blur-xl px-8 py-5 rounded-[32px] flex items-center gap-4 ring-1 ring-white/10">
                    <RefreshCw className="w-5 h-5 animate-spin text-cinematic-violet" />
                    <span className="text-xs font-bold text-cinematic-violet uppercase tracking-[0.2em] animate-pulse">Synthesizing vision...</span>
                  </div>
                </motion.div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </main>

        {/* Input Area */}
        {!activeProjectId && (
          <footer className="p-4 md:p-8 shrink-0 relative z-20">
            <div className="max-w-4xl mx-auto">
              {/* Theme Selection Overlay */}
              {pendingTopic && (
                <div className="mb-6 bg-black/40 backdrop-blur-xl p-6 rounded-[16px] border border-white/5 animate-in slide-in-from-bottom-4 shadow-2xl">
                  <p className="text-[10px] uppercase font-bold text-cinematic-violet mb-4 tracking-[0.2em] flex items-center gap-3">
                    <Palette className="w-4 h-4" />
                    Select Cinematic Archetype:
                  </p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { id: 'Modern', icon: <Zap className="w-5 h-5" />, desc: 'Futuristic Neo' },
                      { id: 'Classic', icon: <BookOpen className="w-5 h-5" />, desc: 'Golden Age' },
                      { id: 'Technical', icon: <Cpu className="w-5 h-5" />, desc: 'Binary Noir' },
                      { id: 'Creative', icon: <Sparkles className="w-5 h-5" />, desc: 'Vibrant Dream' }
                    ].map((theme) => (
                      <button
                        key={theme.id}
                        onClick={() => handleSend('', theme.id)}
                        className="flex flex-col items-center gap-3 p-4 bg-white/5 hover:bg-white/10 rounded-xl border border-white/5 hover:border-cinematic-violet/30 transition-all group"
                      >
                        <div className="p-3 bg-white/5 rounded-xl text-white group-hover:text-cinematic-violet transition-colors">
                          {theme.icon}
                        </div>
                        <div className="text-center">
                          <span className="text-[11px] font-bold text-white block tracking-tighter">{theme.id}</span>
                          <span className="text-[8px] text-white/30 uppercase tracking-widest">{theme.desc}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                  <button 
                    onClick={() => setPendingTopic(null)}
                    className="mt-6 text-[9px] uppercase tracking-[0.25em] font-bold text-white/20 hover:text-cinematic-violet/60 transition-all w-full text-center"
                  >
                    Abort and Reset
                  </button>
                </div>
              )}

              <div className="relative group">
                <div className="relative bg-white/[0.07] backdrop-blur-[16px] rounded-[18px] flex items-center p-2 transition-all duration-300 focus-within:shadow-[0_0_16px_rgba(123,47,255,0.35)]">
                  <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={pendingTopic ? "Select an archetype to continue..." : "Enter a topic to generate cinematic slides..."}
                    disabled={isLoading || !!pendingTopic}
                    className="flex-1 bg-transparent border-none focus:ring-0 text-white placeholder-white/30 px-8 py-5 text-sm md:text-base selection:bg-cinematic-violet/30 resize-none min-h-[64px] max-h-[200px] outline-none"
                    rows={1}
                  />
                  <div className="flex items-center gap-2 pr-3">
                    <button
                      onClick={() => handleSend()}
                      disabled={!input.trim() || isLoading || !!pendingTopic}
                      className={`p-4 bg-white/10 hover:bg-white/20 text-white rounded-[14px] transition-all transform active:scale-95 ${(!input.trim() || isLoading || !!pendingTopic) ? 'opacity-30 cursor-not-allowed' : 'hover:scale-105 hover:bg-cinematic-violet/20'}`}
                    >
                      {isLoading ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </div>
              <p className="mt-4 text-center text-[9px] text-white/20 uppercase tracking-[0.3em] font-bold">
                High Performance Engine • Multi-Spectral Synthesis • Academic Excellence
              </p>
            </div>
          </footer>
        )}
      </motion.div>

      {/* New Project Modal */}
      <AnimatePresence>
        {showProjectModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white dark:bg-[#111827] rounded-3xl p-8 w-full max-w-md shadow-2xl border dark:border-[#1F2937]"
              >
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-2xl">
                    <Folder className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-white">Create New Project</h3>
                    <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">Organize your academic assets</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-widest block mb-2">Project Name</label>
                    <input 
                      type="text" 
                      value={newProjectName}
                      onChange={(e) => setNewProjectName(e.target.value)}
                      placeholder="e.g., Biology Presentation - Cell Structure"
                      className="w-full bg-[#F3F4F6] dark:bg-[#1F2937] border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-600 dark:text-white"
                      autoFocus
                      onKeyDown={(e) => e.key === 'Enter' && handleCreateProject()}
                    />
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button 
                      onClick={() => setShowProjectModal(false)}
                      className="flex-1 px-4 py-3 rounded-xl text-sm font-bold text-[#6B7280] dark:text-[#9CA3AF] hover:bg-gray-100 dark:hover:bg-[#1F2937] transition-colors"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={handleCreateProject}
                      disabled={!newProjectName.trim() || !user}
                      className="flex-1 px-4 py-3 rounded-xl text-sm font-bold bg-[#1A1A1A] dark:bg-indigo-600 text-white hover:bg-black dark:hover:bg-indigo-700 transition-colors disabled:opacity-50"
                    >
                      Create Project
                    </button>
                  </div>
                </div>
              </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
