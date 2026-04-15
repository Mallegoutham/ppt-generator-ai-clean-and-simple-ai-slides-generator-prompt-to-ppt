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
        
        const imagePromises = response.imagePrompts.map(async (imgConfig: any) => {
          const imageUrl = imgConfig.useMainImage && mainImageUrl 
            ? mainImageUrl 
            : await generateImage(imgConfig.prompt);
            
          return { 
            id: Math.random().toString(36).substring(7),
            url: imageUrl, 
            title: imgConfig.title,
            slideContent: imgConfig.slideContent
          };
        });
        
        generatedImages = await Promise.all(imagePromises);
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

      await generatePDF(message.topic || 'Academic', slides, (message.theme as any) || 'Modern');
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
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0F172A] text-[#1A1A1A] dark:text-white font-sans flex flex-col md:flex-row overflow-hidden transition-colors">
      {/* Sidebar for Projects */}
      <AnimatePresence>
        {(isSidebarOpen || window.innerWidth >= 768) && (
          <motion.aside
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            exit={{ x: -300 }}
            className={`fixed md:relative z-30 w-72 h-full bg-white dark:bg-[#111827] border-r border-[#E5E7EB] dark:border-[#1F2937] flex flex-col transition-all duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
          >
            <div className="p-6 border-b border-[#E5E7EB] dark:border-[#1F2937] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-[#1A1A1A] dark:text-white" />
                <h2 className="font-bold text-lg tracking-tight dark:text-white">My Projects</h2>
              </div>
              <button 
                onClick={() => setShowProjectModal(true)}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#1F2937] rounded-lg transition-colors"
                title="New Project"
              >
                <Plus className="w-5 h-5 text-[#6B7280] dark:text-[#9CA3AF]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              <button
                onClick={() => setActiveProjectId(null)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${activeProjectId === null ? 'bg-[#1A1A1A] dark:bg-indigo-600 text-white shadow-md' : 'text-[#4B5563] dark:text-[#9CA3AF] hover:bg-gray-50 dark:hover:bg-[#1F2937]'}`}
              >
                <Sparkles className={`w-4 h-4 ${activeProjectId === null ? 'text-white' : 'text-[#6B7280] dark:text-[#9CA3AF]'}`} />
                New Studio Chat
              </button>

              <div className="pt-4 pb-2">
                <p className="px-4 text-[10px] font-bold text-[#9CA3AF] uppercase tracking-widest mb-2">Saved Projects</p>
                {projects.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Folder className="w-8 h-8 text-gray-200 mx-auto mb-2" />
                    <p className="text-xs text-gray-400">No projects yet. Create one to organize your images!</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {projects.map(project => (
                      <div key={project.id} className="group relative">
                        <button
                          onClick={() => setActiveProjectId(project.id)}
                          className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-all ${activeProjectId === project.id ? 'bg-indigo-50 text-indigo-700 border border-indigo-100' : 'text-[#4B5563] hover:bg-gray-50'}`}
                        >
                          <div className="flex items-center gap-3 truncate">
                            <Folder className={`w-4 h-4 flex-shrink-0 ${activeProjectId === project.id ? 'text-indigo-600' : 'text-[#6B7280]'}`} />
                            <span className="truncate">{project.name}</span>
                          </div>
                          <span className="text-[10px] bg-white px-1.5 py-0.5 rounded border border-gray-100">{project.images.length}</span>
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); handleDeleteProject(project.id); }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 opacity-0 group-hover:opacity-100 hover:text-red-600 transition-all"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-[#E5E7EB] dark:border-[#1F2937] bg-gray-50/50 dark:bg-[#1F2937]/50">
              {user ? (
                <div className="flex items-center gap-3 px-2">
                  <img 
                    src={user.photoURL || ''} 
                    alt={user.displayName || 'User'} 
                    className="w-8 h-8 rounded-full border border-gray-200 dark:border-[#374151]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-[#1A1A1A] dark:text-white truncate">{user.displayName}</p>
                      {isDemoMode && <span className="text-[8px] bg-amber-100 text-amber-700 px-1 rounded font-bold uppercase">Demo</span>}
                    </div>
                    <button 
                      onClick={handleLogout}
                      className="text-[10px] text-red-600 hover:text-red-700 font-medium flex items-center gap-1"
                    >
                      <LogOut className="w-2.5 h-2.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {!isFirebaseConfigured && (
                    <div className="px-2 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-900/30 rounded-lg mb-2">
                      <p className="text-[9px] text-amber-700 dark:text-amber-400 leading-tight flex items-center gap-1">
                        <Shield className="w-2.5 h-2.5" />
                        Firebase not configured
                      </p>
                    </div>
                  )}
                  <button 
                    onClick={handleLogin}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1A1A1A] dark:bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-black dark:hover:bg-indigo-700 transition-all"
                  >
                    {isFirebaseConfigured ? <LogIn className="w-3.5 h-3.5" /> : <UserIcon className="w-3.5 h-3.5" />}
                    {isFirebaseConfigured ? 'Sign In with Google' : 'Sign in as Guest (Demo)'}
                  </button>
                </div>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden relative">
        {/* Mobile Sidebar Toggle */}
        <button 
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="md:hidden fixed bottom-24 right-6 z-40 p-4 bg-[#1A1A1A] text-white rounded-full shadow-xl"
        >
          {isSidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>

        {/* Header */}
        <header className="bg-white dark:bg-[#111827] border-b border-[#E5E7EB] dark:border-[#1F2937] px-6 py-4 flex items-center justify-between sticky top-0 z-20 transition-colors">
          <div className="flex items-center gap-3">
            <div className="bg-[#1A1A1A] dark:bg-indigo-600 p-2 rounded-lg">
              <GraduationCap className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[#1A1A1A] dark:text-white">
                {activeProjectId ? projects.find(p => p.id === activeProjectId)?.name : 'ROG IMG .ai'}
              </h1>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] font-medium uppercase tracking-wider">
                {activeProjectId ? 'Project Gallery' : 'Academic Image Studio'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 rounded-xl bg-gray-100 dark:bg-[#1F2937] text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-[#374151] transition-all"
              title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            {!hasApiKey && (
              <button 
                onClick={handleOpenKeySelector}
                className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full hover:bg-amber-100 transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Select API Key</span>
              </button>
            )}
            <div className="hidden md:flex items-center gap-2 text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] bg-[#F3F4F6] dark:bg-[#1F2937] px-3 py-1.5 rounded-full">
              <Shield className="w-3.5 h-3.5" />
              <span>Safe for University</span>
            </div>
          </div>
        </header>

        {/* Main Chat Area or Project Gallery */}
        <main className="flex-1 w-full mx-auto flex flex-col overflow-hidden">
          {activeProjectId ? (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="max-w-6xl mx-auto">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h2 className="text-2xl font-bold text-[#1A1A1A] dark:text-white">Project Assets</h2>
                    <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">Saved images for your presentation</p>
                  </div>
                  <button 
                    onClick={() => setActiveProjectId(null)}
                    className="flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300"
                  >
                    <Sparkles className="w-4 h-4" />
                    Back to Studio
                  </button>
                </div>

                {projects.find(p => p.id === activeProjectId)?.images.length === 0 ? (
                  <div className="text-center py-20 bg-white dark:bg-[#111827] rounded-3xl border border-dashed border-gray-200 dark:border-[#1F2937]">
                    <ImageIcon className="w-12 h-12 text-gray-200 dark:text-[#1F2937] mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-400 dark:text-gray-500">No images saved yet</h3>
                    <p className="text-sm text-gray-400 dark:text-gray-500 max-w-xs mx-auto mt-2">Go back to the Studio, generate some visuals, and save them to this project!</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {projects.find(p => p.id === activeProjectId)?.images.map((img, idx) => (
                      <motion.div 
                        key={img.id}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: idx * 0.05 }}
                        className="bg-white dark:bg-[#111827] rounded-2xl border border-gray-200 dark:border-[#1F2937] overflow-hidden shadow-sm hover:shadow-md transition-shadow group"
                      >
                        <div className="relative aspect-video overflow-hidden">
                          <img src={img.url} alt={img.title} className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                            <a href={img.url} download className="p-2 bg-white dark:bg-[#1F2937] rounded-full text-gray-900 dark:text-white"><Download className="w-4 h-4" /></a>
                            <button 
                              onClick={() => handleRemoveImageFromProject(img.id, activeProjectId)}
                              className="p-2 bg-white dark:bg-[#1F2937] rounded-full text-red-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="p-4">
                          <h4 className="font-bold text-sm text-[#1A1A1A] dark:text-white truncate">{img.title || 'Untitled Image'}</h4>
                          {img.slideContent && (
                            <div className="mt-2 space-y-1">
                              {img.slideContent.split('\n').filter(p => p.trim()).slice(0, 2).map((point, i) => (
                                <p key={i} className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] line-clamp-1 flex gap-1">
                                  <span className="text-indigo-400">•</span>
                                  {point}
                                </p>
                              ))}
                              {img.slideContent.split('\n').filter(p => p.trim()).length > 2 && (
                                <p className="text-[9px] text-indigo-500 dark:text-indigo-400 font-medium italic">+ more content</p>
                              )}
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
            <div className="flex-1 overflow-y-auto p-4 md:p-6 flex flex-col gap-6">
              <AnimatePresence initial={false}>
                {messages.map((message) => (
                  <motion.div
                    key={message.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className={`max-w-[85%] flex flex-col gap-2 ${message.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div 
                        className={`px-4 py-3 rounded-2xl text-sm leading-relaxed shadow-sm ${
                          message.role === 'user' 
                            ? 'bg-[#1A1A1A] dark:bg-indigo-600 text-white' 
                            : 'bg-white dark:bg-[#1F2937] border border-[#E5E7EB] dark:border-[#374151] text-[#1A1A1A] dark:text-gray-100'
                        }`}
                      >
                        <div className="whitespace-pre-wrap">{message.content}</div>
                      </div>

                      {message.images && message.images.length > 0 && (
                        <div className="w-full space-y-6 mt-4">
                          <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/30 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                              <div className="p-2 bg-indigo-600 rounded-lg text-white">
                                <FileText className="w-5 h-5" />
                              </div>
                              <div>
                                <h4 className="text-sm font-bold text-indigo-900 dark:text-indigo-300">Presentation Ready</h4>
                                <p className="text-[10px] text-indigo-600 dark:text-indigo-400">Download your complete {message.images.length}-slide PDF file.</p>
                              </div>
                            </div>
                            <button
                              onClick={() => handleDownloadPDF(message)}
                              disabled={isDownloading}
                              className={`flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 w-full md:w-auto justify-center ${isDownloading ? 'opacity-70 cursor-not-allowed' : ''}`}
                            >
                              {isDownloading ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                              ) : (
                                <FileText className="w-4 h-4" />
                              )}
                              {isDownloading ? 'Generating File...' : 'Download PDF'}
                            </button>
                          </div>
                          
                          <div className={`grid gap-6 w-full ${message.images.length > 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                          {message.images.map((img, index) => (
                            <motion.div 
                              key={img.id}
                              initial={{ scale: 0.95, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ delay: index * 0.1 }}
                              className="bg-white dark:bg-[#1F2937] border border-[#E5E7EB] dark:border-[#374151] rounded-2xl overflow-hidden shadow-md flex flex-col"
                            >
                              <div className="relative group">
                                <img 
                                  src={img.url} 
                                  alt={img.title || "Generated academic visual"} 
                                  className="w-full h-auto object-cover min-h-[200px] bg-gray-50 dark:bg-[#111827]"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    const target = e.target as HTMLImageElement;
                                    target.src = `https://picsum.photos/seed/${encodeURIComponent(img.title || 'academic')}/800/600?blur=2`;
                                  }}
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                                  {/* Save to Project Dropdown/Button */}
                                  <div className="relative group/save">
                                    <button 
                                      className="p-2 bg-white dark:bg-[#1F2937] rounded-full hover:bg-indigo-50 dark:hover:bg-indigo-900/40 transition-colors"
                                      title="Save to Project"
                                    >
                                      <Folder className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                                    </button>
                                    <div className="absolute bottom-full right-0 mb-2 w-48 bg-white dark:bg-[#1F2937] rounded-xl shadow-xl border border-gray-100 dark:border-[#374151] opacity-0 invisible group-hover/save:opacity-100 group-hover/save:visible transition-all z-30 overflow-hidden">
                                      <div className="p-2 border-b border-gray-50 dark:border-[#374151] bg-gray-50/50 dark:bg-[#111827]/50">
                                        <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">Save to Project</p>
                                      </div>
                                      <div className="max-h-40 overflow-y-auto">
                                        {!user ? (
                                          <button 
                                            onClick={handleLogin}
                                            className="w-full text-left px-3 py-2 text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center gap-2"
                                          >
                                            <LogIn className="w-3 h-3" />
                                            Sign in to Save
                                          </button>
                                        ) : projects.length === 0 ? (
                                          <button 
                                            onClick={() => setShowProjectModal(true)}
                                            className="w-full text-left px-3 py-2 text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center gap-2"
                                          >
                                            <Plus className="w-3 h-3" />
                                            Create Project
                                          </button>
                                        ) : (
                                          projects.map(p => (
                                            <button
                                              key={p.id}
                                              onClick={() => handleSaveImageToProject(img, p.id)}
                                              className="w-full text-left px-3 py-2 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#111827] flex items-center justify-between"
                                            >
                                              <span className="truncate">{p.name}</span>
                                              {p.images.some(i => i.id === img.id) && <Check className="w-3 h-3 text-green-500" />}
                                            </button>
                                          ))
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                                {img.title && (
                                  <div className="absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-sm p-2">
                                    <p className="text-white text-xs font-medium truncate">{img.title}</p>
                                  </div>
                                )}
                              </div>
                              {img.slideContent && (
                                <div className="p-4 bg-white dark:bg-[#1F2937] border-t border-[#E5E7EB] dark:border-[#374151]">
                                  <p className="text-[10px] font-bold text-[#6B7280] dark:text-[#9CA3AF] uppercase tracking-wider mb-2">Suggested Slide Content:</p>
                                  <ul className="space-y-1.5">
                                    {img.slideContent.split('\n').filter(p => p.trim()).map((point, i) => (
                                      <li key={i} className="text-xs text-[#4B5563] dark:text-gray-300 leading-relaxed flex gap-2">
                                        <span className="text-indigo-500 font-bold">•</span>
                                        {point}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    )}

                      {message.suggestions && message.suggestions.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {message.suggestions.map((suggestion, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleSuggestionClick(suggestion)}
                              className="text-xs font-medium px-3 py-1.5 bg-white dark:bg-[#1F2937] border border-[#E5E7EB] dark:border-[#374151] rounded-full hover:border-[#1A1A1A] dark:hover:border-indigo-500 hover:bg-[#F9FAFB] dark:hover:bg-indigo-900/20 transition-all flex items-center gap-1.5 dark:text-gray-300"
                            >
                              <Sparkles className="w-3 h-3 text-[#6B7280]" />
                              {suggestion}
                              <ChevronRight className="w-3 h-3" />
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
                  <div className="bg-white dark:bg-[#1F2937] border border-[#E5E7EB] dark:border-[#374151] px-4 py-3 rounded-2xl flex items-center gap-3 shadow-sm">
                    <RefreshCw className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                    <span className="text-sm text-[#6B7280] dark:text-gray-300 font-medium">ROG IMG is crafting your visuals...</span>
                  </div>
                </motion.div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </main>

        {/* Input Area - Only show in Studio mode */}
        {!activeProjectId && (
          <footer className="bg-white dark:bg-[#111827] border-t border-[#E5E7EB] dark:border-[#1F2937] p-4 md:p-6 transition-colors">
            <div className="max-w-4xl w-full mx-auto">
              {/* Theme Selection Overlay */}
              {pendingTopic && (
                <div className="mb-4 p-4 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/30 rounded-2xl animate-in slide-in-from-bottom-4">
                  <p className="text-xs font-bold text-indigo-900 dark:text-indigo-300 mb-3 flex items-center gap-2">
                    <Palette className="w-4 h-4" />
                    Select a theme for your presentation:
                  </p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { id: 'Modern', icon: <Zap className="w-4 h-4" />, desc: 'Clean & Indigo' },
                      { id: 'Classic', icon: <BookOpen className="w-4 h-4" />, desc: 'Serif & Blue' },
                      { id: 'Technical', icon: <Cpu className="w-4 h-4" />, desc: 'Mono & Emerald' },
                      { id: 'Creative', icon: <Sparkles className="w-4 h-4" />, desc: 'Bold & Pink' }
                    ].map((theme) => (
                      <button
                        key={theme.id}
                        onClick={() => handleSend('', theme.id)}
                        className="flex flex-col items-center gap-2 p-3 bg-white dark:bg-[#1F2937] border border-indigo-100 dark:border-indigo-900/30 rounded-xl hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md transition-all group"
                      >
                        <div className="p-2 bg-indigo-50 dark:bg-indigo-900/40 rounded-lg text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                          {theme.icon}
                        </div>
                        <div className="text-center">
                          <span className="text-xs font-bold text-gray-900 dark:text-white block">{theme.id}</span>
                          <span className="text-[10px] text-gray-500 dark:text-gray-400">{theme.desc}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                  <button 
                    onClick={() => setPendingTopic(null)}
                    className="mt-3 text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline w-full text-center"
                  >
                    Cancel and go back
                  </button>
                </div>
              )}

              <div className="relative">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={pendingTopic ? "Select a theme above..." : "Enter an academic topic (e.g., Photosynthesis, Black Holes)..."}
                  disabled={isLoading || !!pendingTopic}
                  className="w-full bg-[#F3F4F6] dark:bg-[#1F2937] border-none rounded-2xl px-4 py-4 pr-14 text-sm focus:ring-2 focus:ring-[#1A1A1A] dark:focus:ring-indigo-600 resize-none min-h-[60px] max-h-[200px] disabled:opacity-50 dark:text-white"
                  rows={1}
                />
                <button
                  onClick={() => handleSend()}
                  disabled={!input.trim() || isLoading || !!pendingTopic}
                  className="absolute right-3 bottom-3 p-2 bg-[#1A1A1A] dark:bg-indigo-600 text-white rounded-xl disabled:opacity-50 disabled:cursor-not-allowed hover:bg-black dark:hover:bg-indigo-700 transition-colors"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 justify-center text-[10px] text-[#9CA3AF] font-medium uppercase tracking-widest">
                <div className="flex items-center gap-1.5">
                  <Layout className="w-3 h-3" />
                  <span>16:9 Slides</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <FileText className="w-3 h-3" />
                  <span>Report Covers</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Maximize2 className="w-3 h-3" />
                  <span>High Resolution</span>
                </div>
              </div>
            </div>
          </footer>
        )}
      </div>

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
