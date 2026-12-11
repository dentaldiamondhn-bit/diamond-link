'use client';

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, X, Send, Loader2, User, MessageCircle, Maximize2, Sparkles } from 'lucide-react';
import { useUser } from '@clerk/nextjs';
import { useUserRole } from '@/hooks/useUserRole';
import { useCoBrowse, type PeerInfo } from '@/hooks/useCoBrowse';
import { RemoteCursorOverlay } from '@/components/support/RemoteCursorOverlay';

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
}

function SupportWidgetImpl({ variant = 'floating' }: { variant?: 'floating' | 'header' } = {}) {
  const {
    isSharing,
    sessionId,
    channel,
    channelConnected,
    agentInfo,
    remoteCursor,
    pings,
    startSupportSession,
    stopSupportSession,
  } = useCoBrowse();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'soporte' | 'chat'>('soporte');
  const [minimized, setMinimized] = useState(false);
  const wasSharingRef = useRef(false);

  const agentUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/tech-support/co-browse/${sessionId}`
    : '';

  const headerTrigger = (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors print:hidden"
      title="Soporte remoto y asistente de IA"
    >
      <MessageCircle size={20} />
    </button>
  );

  useEffect(() => {
    if (!isSharing) {
      wasSharingRef.current = false;
      const id = setTimeout(() => setMinimized(false), 0);
      return () => clearTimeout(id);
    } else if (agentInfo && !wasSharingRef.current) {
      wasSharingRef.current = true;
      const id = setTimeout(() => setMinimized(true), 0);
      return () => clearTimeout(id);
    }
  }, [isSharing, agentInfo]);

  if (isSharing && channel) {
    return (
      <>
        {typeof window !== 'undefined' && createPortal(
          <>
            <RemoteCursorOverlay remoteCursor={remoteCursor} pings={pings} />
            {minimized ? (
              <MinimizedSessionIndicator
                agentInfo={agentInfo}
                connected={channelConnected}
                onExpand={() => setMinimized(false)}
                onStop={stopSupportSession}
              />
            ) : (
              <ActiveSupportPanel
                connected={channelConnected}
                agentUrl={agentUrl}
                agentInfo={agentInfo}
                onStop={stopSupportSession}
                onMinimize={() => setMinimized(true)}
              />
            )}
          </>,
          document.body
        )}
        {variant === 'header' && headerTrigger}
      </>
    );
  }

  return (
    <>
      {typeof window !== 'undefined' && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              style={{ transformOrigin: 'bottom right' }}
              className="fixed bottom-5 right-5 z-[70] w-[380px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-white/10 bg-slate-900/95 backdrop-blur-xl shadow-2xl print:hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-slate-950/60">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Sparkles size={16} />
                  Soporte remoto
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-100 hover:bg-white/5 rounded-lg transition-colors"
                  aria-label="Cerrar panel de soporte"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-white/10 bg-white/5">
                <button
                  type="button"
                  onClick={() => setTab('soporte')}
                  className={`flex-1 px-3 py-2.5 text-sm font-medium transition-colors ${
                    tab === 'soporte'
                      ? 'text-teal-400 border-b-2 border-teal-500 bg-slate-800/30'
                      : 'text-slate-500 hover:text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <i className="fas fa-tower-cell mr-1.5" />
                  Compartir pantalla
                </button>
                <button
                  type="button"
                  onClick={() => setTab('chat')}
                  className={`flex-1 px-3 py-2.5 text-sm font-medium transition-colors ${
                    tab === 'chat'
                      ? 'text-teal-400 border-b-2 border-teal-500 bg-slate-800/30'
                      : 'text-slate-500 hover:text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <Bot size={16} className="mr-1 inline-block -mt-0.5" />
                  Chat IA
                </button>
              </div>

              {tab === 'soporte' ? (
                <div className="space-y-3 p-4">
                  <p className="text-xs text-slate-500">
                    Comparte tu pantalla en vivo con un agente de soporte. Los datos de
                    pacientes se ocultan automáticamente (cumplimiento HIPAA).
                  </p>
                  <button
                    type="button"
                    onClick={() => void startSupportSession()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-teal-500/40 bg-teal-500/10 px-4 py-3 text-sm font-semibold text-teal-400 hover:bg-teal-500/20 transition-[background,border] duration-150"
                  >
                    <i className="fas fa-tower-broadcast" />
                    Iniciar sesión en vivo
                  </button>
                </div>
              ) : (
                <AiChatPanel />
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {variant === 'header' ? (
        headerTrigger
      ) : (
        !open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-full border border-white/10 bg-slate-900/95 backdrop-blur-xl px-5 py-3 text-sm font-semibold text-slate-100 shadow-2xl transition-[background,border] duration-150 hover:bg-teal-500/10 hover:border-teal-500/40 print:hidden"
            title="Soporte remoto y asistente de IA"
          >
            <MessageCircle size={18} className="text-teal-400" />
            Soporte remoto
          </button>
        )
      )}
    </>
  );
}

function MinimizedSessionIndicator({
  agentInfo,
  connected,
  onExpand,
  onStop,
}: {
  agentInfo: PeerInfo | null;
  connected: boolean;
  onExpand: () => void;
  onStop: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ duration: 0.15 }}
      className="fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-full border border-white/10 bg-slate-900/95 backdrop-blur-xl shadow-2xl px-3 py-2 print:hidden"
    >
      {agentInfo?.imageUrl ? (
        <img
          src={agentInfo.imageUrl}
          alt={agentInfo.name || 'Agente'}
          className="h-6 w-6 shrink-0 rounded-full object-cover border border-white/10"
        />
      ) : (
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-teal-500/50 bg-teal-500/10 text-[10px] font-bold text-teal-400">
          {(agentInfo?.name || 'S').charAt(0).toUpperCase()}
        </div>
      )}

      <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
        <span
          className={`h-2 w-2 rounded-full ${
            connected ? 'bg-teal-400' : 'bg-red-500'
          }`}
        />
        {agentInfo?.name || 'Soporte'}
      </span>

      <button
        type="button"
        onClick={onExpand}
        className="ml-1 flex h-6 w-6 items-center justify-center rounded-full border border-white/10 text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-colors"
        title="Expandir panel de soporte"
      >
        <Maximize2 size={14} />
      </button>

      <button
        type="button"
        onClick={onStop}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-white/10 text-red-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
        title="Terminar sesión"
      >
        <i className="fas fa-phone-slash text-xs" />
      </button>
    </motion.div>
  );
}

function ActiveSupportPanel({
  connected,
  agentUrl,
  agentInfo,
  onStop,
  onMinimize,
}: {
  connected: boolean;
  agentUrl: string;
  agentInfo: PeerInfo | null;
  onStop: () => void;
  onMinimize?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copySession = async () => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(agentUrl);
    } else {
      const input = document.createElement('input');
      input.value = agentUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed bottom-5 right-5 z-[70] w-[380px] max-w-[calc(100vw-2.5rem)] rounded-2xl border border-white/10 bg-slate-900/95 backdrop-blur-xl shadow-2xl print:hidden">
      <div className="flex items-center justify-between rounded-t-2xl border-b border-white/10 px-4 py-3 bg-slate-950/60">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <i className={`fas fa-record-vinyl ${connected === false ? '' : 'animate-pulse'} text-teal-400`} />
          Sesión de soporte activa
        </div>
        <div className="flex items-center gap-1">
          {onMinimize && (
            <button
              type="button"
              onClick={onMinimize}
              className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-white/10 transition-colors"
              title="Minimizar panel"
            >
              <i className="fas fa-minus" />
            </button>
          )}
          <button
            type="button"
            onClick={onStop}
            className="flex items-center gap-1 rounded-full border border-red-500/50 bg-red-500/10 px-3 py-1 text-xs font-medium text-red-400 hover:bg-red-500/20 transition-colors"
          >
            <i className="fas fa-phone-slash" />
            Terminar
          </button>
        </div>
      </div>

      {connected === false && (
        <div className="flex items-center gap-2 border border-red-500/50 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-400 ring-1 ring-red-500/20">
          <i className="fas fa-exclamation-triangle" />
          Relay desconectado — la sesión no está transmitiendo.
        </div>
      )}

      <div className="space-y-3 p-4">
        {agentInfo && (
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-800/40 px-3 py-2.5">
            {agentInfo.imageUrl ? (
              <img
                src={agentInfo.imageUrl}
                alt={agentInfo.name || 'Agente'}
                className="h-10 w-10 shrink-0 rounded-full object-cover border border-white/10"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-teal-500/50 bg-teal-500/10 text-[10px] font-bold text-teal-400">
                {(agentInfo.name || 'S').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-slate-100">
                {agentInfo.name || 'Agente de soporte'}
              </p>
              <p className="flex items-center gap-1 text-[11px] text-slate-500">
                <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-teal-400' : 'bg-red-500'}`} />
                Agente conectado — viendo tu pantalla
              </p>
            </div>
          </div>
        )}

        <p className="text-xs text-slate-500">
          Comparte este enlace con el agente de soporte para que vea tu pantalla en vivo:
        </p>

        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded-lg border border-white/10 bg-slate-800/50 px-2 py-1.5 text-[11px] text-slate-400">
            {agentUrl}
          </code>
          <button
            type="button"
            onClick={copySession}
            className="rounded-lg border border-white/10 bg-slate-800/40 px-3 py-1.5 text-xs font-medium text-teal-400 hover:bg-teal-500/20 hover:text-teal-300 transition-[background,border] duration-150"
          >
            <i className={`fas ${copied ? 'fa-check' : 'fa-copy'} mr-1`} />
            {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-800/40 px-3 py-2 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <i className="fas fa-satellite-dish mr-1 text-teal-400" />
            Relay
          </span>
          {connected === null ? (
            <span className="flex items-center gap-1 text-slate-400">
              <i className="fas fa-spinner animate-pulse" /> Conectando…
            </span>
          ) : connected ? (
            <span className="flex items-center gap-1 font-medium text-teal-400">
              <span className="h-2 w-2 rounded-full bg-teal-400" />
              En vivo
            </span>
          ) : (
            <span className="flex items-center gap-1 font-medium text-red-500">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              Desconectado
            </span>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500">
          Los datos de pacientes se ocultan automáticamente (cumplimiento HIPAA).
        </p>
      </div>
    </div>
  );
}

const AGENT_ROLES = ['tech_support', 'admin', 'doctor', 'staff'];

function AiChatPanel() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [agentMode, setAgentMode] = useState(false);
  const [skills, setSkills] = useState<Array<{ id: string; name: string; category: string; metadata?: any }>>([]);
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { userRole, userId, isLoaded } = useUserRole();
  const { user } = useUser();

  useEffect(() => {
    if (AGENT_ROLES.includes(userRole || '')) {
      const fetchSkills = async () => {
        try {
          const res = await fetch('/api/skills');
          const data = await res.json();
          const allSkills = data.skills || [];
          let filteredSkills = allSkills;
          if (userRole === 'staff') {
            filteredSkills = allSkills.filter((skill: { category?: string; name?: string; description?: string }) =>
              skill.category === 'code' ||
              skill.category === 'app' ||
              (skill.name || '').toLowerCase().includes('code') ||
              (skill.name || '').toLowerCase().includes('app') ||
              (skill.description || '').toLowerCase().includes('code') ||
              (skill.description || '').toLowerCase().includes('app')
            );
          }
          setSkills(filteredSkills);
        } catch (e) {
          console.error('Failed to fetch skills', e);
        }
      };
      void fetchSkills();
    }
  }, [userRole]);

  const loadHistory = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await fetch(`/api/groq-chat?userId=${encodeURIComponent(userId)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load chat history');
      if (Array.isArray(data.messages)) {
        setMessages(data.messages);
        setConversationId(data.conversationId || null);
      }
    } catch (e) {
      console.error('Failed to load chat history', e);
    }
  }, [userId]);

  useEffect(() => {
    if (userId) {
      void loadHistory();
    }
  }, [userId, loadHistory]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!isLoaded) return null;

  const sendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      role: 'user',
      content: input.trim(),
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/groq-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMessage.content,
          userRole: userRole || 'guest',
          userId,
          conversationId,
          agentMode: AGENT_ROLES.includes(userRole || '') ? agentMode : false,
          skillId: AGENT_ROLES.includes(userRole || '') ? selectedSkill : undefined,
        }),
      });
      if (!response.ok) throw new Error('Failed to send message');
      const data = await response.json();
      if (data.conversationId) setConversationId(data.conversationId);
      const assistantMessage: Message = {
        role: 'assistant',
        content: data.message,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error) {
      console.error('Chat error:', error);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Lo siento, tuve un error. Inténtalo de nuevo más tarde.', timestamp: new Date().toISOString() },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex h-[420px] flex-col bg-white dark:bg-slate-950">
      {/* Assistant header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 dark:border-white/10">
        <div className="flex items-center gap-2">
          <Sparkles size={18} className="text-teal-400" />
          <div>
            <h3 className="font-medium text-sm leading-tight text-slate-900 dark:text-slate-100">Asistente IA</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
              {userRole ? `${userRole.replace('_', ' ')} Modo` : 'Invitado'}
            </p>
          </div>
        </div>
      </div>

      {AGENT_ROLES.includes(userRole || '') && (
        <div className="border-b border-white/10 bg-slate-50 dark:bg-slate-900/30 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-medium text-xs text-slate-600 dark:text-slate-400">Modo agente</span>
            <button
              type="button"
              onClick={() => setAgentMode(!agentMode)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                agentMode ? 'bg-teal-500 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-300'
              }`}
            >
              <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                agentMode ? 'translate-x-5' : 'translate-x-1'
              }`} />
            </button>
          </div>
          {agentMode && skills.length > 0 && (
            <div>
              <select
                value={selectedSkill || ''}
                onChange={(e) => setSelectedSkill(e.target.value || null)}
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500/30"
              >
                <option value="">Sin habilidad seleccionada</option>
                {(() => {
                  const grouped = skills.reduce((acc, skill) => {
                    const division = skill.metadata?.division || skill.category || 'Otro';
                    if (!acc[division]) acc[division] = [];
                    acc[division].push(skill);
                    return acc;
                  }, {} as Record<string, typeof skills>);
                  return Object.entries(grouped).map(([division, divisionSkills]) => (
                    <optgroup key={division} label={division.charAt(0).toUpperCase() + division.slice(1).replace('-', ' ')}>
                      {divisionSkills.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.metadata?.emoji ? `${String(s.metadata.emoji)} ` : ''}
                          {s.name}
                        </option>
                      ))}
                    </optgroup>
                  ));
                })()}
              </select>
              {userRole === 'staff' && (
                <div className="mt-1 text-xs italic text-slate-500 dark:text-slate-400">
                  * Habilidades limitadas para {userRole.replace('_', ' ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-4 text-center text-slate-500 dark:text-slate-400">
            <Sparkles size={48} className="mb-4 text-slate-400" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">¿En qué puedo ayudarte hoy?</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Consulta sobre pacientes, citas o navegación en el sistema.
            </p>
          </div>
        ) : (
          [...messages]
            .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
            .filter((m) => m.role !== 'system')
            .map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`flex max-w-[85%] gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                  {msg.role === 'user' && user?.imageUrl ? (
                    <img src={user.imageUrl} alt="User avatar" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                  ) : (
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300`}>
                      {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                    </div>
                  )}
                  <div className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div className={`rounded-xl p-3 text-sm ${
                      msg.role === 'user'
                        ? 'bg-slate-900 text-white'
                        : 'border border-white/10 bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    }`}>
                      {msg.content}
                    </div>
                    <span className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              </div>
            ))
        )}
        {isLoading && (
          <div className="flex justify-start">
            <div className="flex max-w-[85%] gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-slate-800 text-teal-400">
                <Bot size={16} />
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white dark:bg-slate-800 p-4 shadow-sm">
                <div className="h-2 w-2 animate-pulse rounded-full bg-teal-400" style={{ animationDelay: '0ms' }} />
                <div className="h-2 w-2 animate-pulse rounded-full bg-teal-400" style={{ animationDelay: '150ms' }} />
                <div className="h-2 w-2 animate-pulse rounded-full bg-teal-400" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={sendMessage} className="flex items-end gap-2 border-t border-white/10 bg-white dark:bg-slate-950 p-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
          placeholder="Escribe un mensaje…"
          rows={1}
          className="min-h-[44px] max-h-32 flex-1 resize-none rounded-xl border border-white/10 bg-white dark:bg-slate-900/60 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder-slate-500 focus:border-teal-500/40 focus:outline-none focus:ring-1 focus:ring-teal-500/30"
        />
        <button
          type="submit"
          disabled={!input.trim() || isLoading}
          className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-teal-500 text-white transition-[background,border] duration-150 hover:bg-teal-400 hover:border-teal-400 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
          aria-label="Enviar mensaje"
        >
          {isLoading ? <Loader2 size={18} className="animate-spin text-white" /> : <Send size={18} />}
        </button>
      </form>
    </div>
  );
}

export const SupportWidget = memo(SupportWidgetImpl);
