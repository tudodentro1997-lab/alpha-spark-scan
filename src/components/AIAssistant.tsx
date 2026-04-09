import { useState, useRef, useEffect } from "react";
import { type CryptoAsset, getSignalColor } from "@/lib/crypto-data";
import { MessageSquareText, X, Send, Bot, User, Sparkles, Target, Zap, Activity } from "lucide-react";
import { simulateAIResponse } from "@/lib/ai-mock";
import { formatCurrency } from "@/lib/crypto-data";

interface AIAssistantProps {
  asset: CryptoAsset;
}

interface ChatMessage {
  id: string;
  role: "user" | "ai";
  content: string;
}

export function AIAssistant({ asset }: AIAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize with a contextual greeting when opened for the first time for a new asset
  useEffect(() => {
    if (isOpen && messages.length === 0) {
      setMessages([
        {
          id: "init",
          role: "ai",
          content: `Olá! Eu sou o assistente de IA da Alpha Spark. Estou acompanhando a análise de **${asset.symbol}**. Percebi que o cenário atual é de ${asset.marketScenario.situation}. Tem alguma dúvida sobre o sinal de ${asset.signal} ou os alvos?`
        }
      ]);
    }
  }, [isOpen, asset.symbol]);

  // Scroll handler
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isTyping]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isTyping) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: "user",
      content: input.trim()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput("");
    setIsTyping(true);

    try {
      const responseContent = await simulateAIResponse(userMessage.content, asset);
      const aiResponse: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: "ai",
        content: responseContent
      };
      setMessages(prev => [...prev, aiResponse]);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: "ai",
        content: "Oops, tive um problema ao analisar o contexto. Tente perguntar novamente."
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  // Cores dinâmicas para o botão baseadas no sinal
  let buttonColor = "bg-primary";
  let buttonShadow = "shadow-primary/50";
  if (asset.signal === "Long") {
      buttonColor = "bg-success";
      buttonShadow = "shadow-success/50";
  } else if (asset.signal === "Short") {
      buttonColor = "bg-destructive";
      buttonShadow = "shadow-destructive/50";
  } else if (asset.signal === "Aguardar") {
      buttonColor = "bg-warning";
      buttonShadow = "shadow-warning/50";
  }

  // Permite bold markdown simples no chat (ex: **texto**)
  const renderText = (txt: string) => {
    const parts = txt.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={i} className="text-foreground">{part.slice(2, -2)}</strong>;
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <>
      {/* Botão Flutuante (Floating Action Button) */}
      <button
        onClick={() => setIsOpen(true)}
        className={`fixed bottom-6 right-6 lg:bottom-10 lg:right-10 w-14 h-14 rounded-full shadow-lg hover:scale-105 active:scale-95 transition-all z-40 flex items-center justify-center ${buttonColor} ${isOpen ? 'scale-0 opacity-0' : 'scale-100 opacity-100'}`}
        style={{ boxShadow: \`0 8px 30px var(--tw-shadow-color)\` }}
      >
        <span className="absolute inset-0 rounded-full animate-ping opacity-20 bg-white" />
        <MessageSquareText size={24} className="text-white" />
        {/* Indicador pulsante */}
        <span className="absolute top-0 right-0 w-3.5 h-3.5 bg-background rounded-full border-2 border-transparent flex items-center justify-center">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
        </span>
      </button>

      {/* Overlay escuro em telas pequenas para fechar clicando fora */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-background/50 backdrop-blur-sm z-40 md:hidden" 
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Slide-over Container (Sidebar Direita) */}
      <div 
        className={`fixed top-0 right-0 h-full w-full sm:w-[400px] bg-card border-l border-border shadow-2xl z-50 transform transition-transform duration-300 ease-in-out flex flex-col \${isOpen ? 'translate-x-0' : 'translate-x-[100%]'}`}
      >
        {/* Header da Sidebar */}
        <div className="p-4 border-b border-border/50 bg-secondary/30 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white \${buttonColor}`}>
              <Sparkles size={20} />
            </div>
            <div>
              <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                Assistente de Análise
                <span className="bg-primary/20 text-primary text-[10px] px-1.5 py-0.5 rounded font-bold uppercase">AI</span>
              </h3>
              <p className="text-xs text-muted-foreground">Lendo contexto de {asset.symbol}</p>
            </div>
          </div>
          <button 
            onClick={() => setIsOpen(false)}
            className="w-8 h-8 rounded-full hover:bg-secondary flex items-center justify-center text-muted-foreground transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Resumo Rápido da IA */}
        <div className="p-4 shrink-0 bg-background/50 border-b border-border/30">
          <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1.5">
            <Activity size={12} className="text-primary" /> 
            Contexto Ativo
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2 rounded bg-secondary/50">
              <span className="text-[10px] text-muted-foreground block">Tendência</span>
              <span className="text-xs font-bold text-foreground">{asset.marketScenario.trend}</span>
            </div>
            <div className="p-2 rounded bg-secondary/50">
              <span className="text-[10px] text-muted-foreground block">Sinal</span>
              <span className={\`text-xs font-bold \${getSignalColor(asset.signal)}\`}>{asset.signal.toUpperCase()}</span>
            </div>
            <div className="p-2 rounded bg-secondary/50 col-span-2 flex justify-between items-center">
              <div>
                <span className="text-[10px] text-muted-foreground block">Alvo Principal (Entrada/Take)</span>
                <span className="text-xs font-bold text-foreground number-mono">{formatCurrency(asset.entryPrice || 0)} →</span>
              </div>
              <span className="text-sm font-bold text-success number-mono">{formatCurrency(asset.tradeStrategy.takeProfit)}</span>
            </div>
          </div>
        </div>

        {/* Área de Mensagens */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg) => (
            <div key={msg.id} className={`flex gap-3 \${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
              {/* Avatar do Usuário ou Robô */}
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 \${msg.role === "user" ? "bg-accent text-accent-foreground" : "bg-primary/20 text-primary"}`}>
                {msg.role === "user" ? <User size={16} /> : <Bot size={16} />}
              </div>
              
              {/* Balão de Mensagem */}
              <div 
                className={`max-w-[80%] rounded-2xl p-3 text-sm leading-relaxed
                \${msg.role === "user" 
                  ? "bg-primary text-primary-foreground rounded-tr-none" 
                  : "bg-secondary text-muted-foreground rounded-tl-none border border-border/50"}`}
              >
                {renderText(msg.content)}
              </div>
            </div>
          ))}
          
          {/* Indicador de "Digitando" */}
          {isTyping && (
             <div className="flex gap-3 flex-row">
              <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-primary/20 text-primary">
                <Bot size={16} />
              </div>
              <div className="bg-secondary rounded-2xl rounded-tl-none p-4 flex items-center gap-1.5 border border-border/50">
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Footer com Input */}
        <div className="p-4 border-t border-border/50 bg-card shrink-0">
           {/* Sugestões de perguntas */}
           {messages.length === 1 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {['Por que deu esse sinal?', 'Quais os alvos de lucro?', 'Esse sinal é confiável?'].map((q, i) => (
                <button 
                  key={i}
                  onClick={() => { setInput(q); }}
                  className="text-[10px] px-2 py-1 rounded-full border border-primary/30 text-primary hover:bg-primary/10 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSendMessage} className="relative flex items-center">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre esta análise..."
              className="w-full bg-secondary/50 border border-border rounded-full pl-4 pr-12 py-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground transition-all"
            />
            <button
              type="submit"
              disabled={!input.trim() || isTyping}
              className="absolute right-1 w-10 h-10 rounded-full flex items-center justify-center text-primary disabled:text-muted-foreground hover:bg-primary/10 transition-colors disabled:hover:bg-transparent"
            >
              <Send size={18} />
            </button>
          </form>
          <div className="text-center mt-2">
            <p className="text-[9px] text-muted-foreground/60 flex items-center justify-center gap-1">
              <Zap size={8} /> Alpha Spark AI usa um modelo simulado para contexto
            </p>
          </div>
        </div>

      </div>
    </>
  );
}
