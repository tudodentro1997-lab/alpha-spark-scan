import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { authApi } from '@/lib/auth-api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Mail, Lock, LogIn, ShieldCheck, MailWarning, Chrome, UserPlus, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { TechWorldMap } from "@/components/TechWorldMap";
import { isSocialPasswordLoginError } from "@/lib/auth-login-flow";
import { getUserFacingErrorMessage } from "@/lib/public-messages";

const getFriendlyLoginError = (error: unknown) => {
    if (isSocialPasswordLoginError(error)) {
        return {
            title: "Use o Google para entrar",
            description: "Esta conta foi criada com Google. Toque em \"Continuar com Google\" para acessar o app."
        };
    }

    return {
        title: "Erro no Login",
        description: getUserFacingErrorMessage(error, "Não foi possível entrar. Confira suas credenciais e tente novamente.")
    };
};

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [name, setName] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [step, setStep] = useState<'login' | 'otp' | 'register' | 'forgot' | 'reset'>('login');
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [resendTimer, setResendTimer] = useState(0);
    const [isCreatingPasswordForSocialAccount, setIsCreatingPasswordForSocialAccount] = useState(false);
    const { loginWithEmail, registerWithEmail, verifyEmailCode, loginWithGoogle, isAuthenticated } = useAuth();
    const { toast } = useToast();
    const navigate = useNavigate();

    // Timer para reenvio de OTP
    React.useEffect(() => {
        let interval: NodeJS.Timeout;
        if (resendTimer > 0) {
            interval = setInterval(() => setResendTimer((prev) => prev - 1), 1000);
        }
        return () => clearInterval(interval);
    }, [resendTimer]);

    React.useEffect(() => {
        if (isAuthenticated && step === 'login') {
            navigate('/', { replace: true });
        }
    }, [isAuthenticated, navigate, step]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading) return;
        setIsLoading(true);

        try {
            const result = await loginWithEmail(email, password);
            if (result.requireOTP) {
                setStep('otp');
                setResendTimer(60);
                toast({ title: "Confirme seu e-mail", description: "Enviamos um codigo de verificacao para concluir o login." });
                return;
            }

            toast({ title: "Bem-vindo!", description: "Login realizado com sucesso." });
            navigate('/', { replace: true });
        } catch (err: unknown) {
            if (isSocialPasswordLoginError(err)) {
                setPassword('');
                setConfirmPassword('');
                setIsCreatingPasswordForSocialAccount(true);
                setStep('forgot');
                toast({
                    title: "Defina sua senha",
                    description: "Confirme seu e-mail com um código para ativar também o acesso por senha."
                });
                return;
            }
            const loginError = getFriendlyLoginError(err);
            toast({
                variant: "destructive",
                title: loginError.title,
                description: loginError.description
            });
        } finally {
            setIsLoading(false);
        }
    };
    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading) return;

        if (password !== confirmPassword) {
            return toast({ variant: "destructive", title: "Erro", description: "As senhas não coincidem." });
        }
        if (password.length < 6) {
            return toast({ variant: "destructive", title: "Erro", description: "A senha deve ter pelo menos 6 caracteres." });
        }

        setIsLoading(true);
        try {
            await registerWithEmail(name, email, password);
            setStep('otp');
            setResendTimer(60);
            toast({ title: "Conta criada", description: "Enviamos um codigo para confirmar seu e-mail." });
        } catch (err: unknown) {
            toast({ variant: "destructive", title: "Erro no Cadastro", description: getUserFacingErrorMessage(err, "Não foi possível criar a conta. Confira os dados e tente novamente.") });
        } finally {
            setIsLoading(false);
        }
    };
    const handleVerifyOTP = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        try {
            await verifyEmailCode(email, otpCode);
            toast({ title: "Bem-vindo!", description: "Login realizado com sucesso." });
            navigate('/', { replace: true });
        } catch (err: unknown) {
            toast({ variant: "destructive", title: "Código inválido", description: getUserFacingErrorMessage(err, "Não foi possível confirmar o código. Confira e tente novamente.") });
        } finally {
            setIsLoading(false);
        }
    };
    const handleResendOTP = async () => {
        if (resendTimer > 0 || isLoading) return;
        setIsLoading(true);
        try {
            await loginWithEmail(email, password);
            setResendTimer(60);
            toast({ title: "Código Reenviado!", description: "Verifique sua caixa de entrada." });
        } catch (err) {
            toast({ variant: "destructive", title: "Erro", description: "Não foi possível reenviar o código." });
        } finally {
            setIsLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        if (isLoading) return;
        setIsLoading(true);
        try {
            await loginWithGoogle();
            toast({ title: "Sucesso!", description: "Login realizado via Google." });
            navigate('/');
        } catch (error: unknown) {
            toast({ 
                variant: "destructive", 
                title: "Erro no Google", 
                description: getUserFacingErrorMessage(error, "Não foi possível entrar com Google. Tente novamente.")
            });
        } finally {
            setIsLoading(false);
        }
    };

    const handleForgotPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading) return;
        if (!email) return toast({ variant: "destructive", title: "Erro", description: "Insira seu e-mail primeiro." });
        
        setIsLoading(true);
        try {
            await authApi.forgotPassword(email);
            setStep('reset');
            toast({ title: "Código enviado!", description: "Verifique sua caixa de entrada e informe o código para criar a nova senha." });
        } catch (err: unknown) {
            toast({ variant: "destructive", title: "Erro", description: getUserFacingErrorMessage(err, "Não foi possível solicitar a recuperação agora.") });
        } finally {
            setIsLoading(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading) return;
        if (password !== confirmPassword) {
            return toast({ variant: "destructive", title: "Erro", description: "As senhas não coincidem." });
        }
        if (password.length < 6) {
            return toast({ variant: "destructive", title: "Erro", description: "A senha deve ter pelo menos 6 caracteres." });
        }

        setIsLoading(true);
        try {
            await authApi.resetPassword(email, otpCode, password);
            setStep('login');
            setOtpCode('');
            setPassword('');
            setConfirmPassword('');
            setIsCreatingPasswordForSocialAccount(false);
            toast({ title: "Senha atualizada", description: "Entre novamente usando sua nova senha." });
        } catch (err: unknown) {
            toast({ variant: "destructive", title: "Erro", description: getUserFacingErrorMessage(err, "Código inválido ou expirado. Confira e tente novamente.") });
        } finally {
            setIsLoading(false);
        }
    };

    const AndrosLogo = ({ className = "w-6 h-6" }: { className?: string }) => (
      <svg viewBox="0 0 100 100" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="logo-gold" x1="50" y1="35" x2="50" y2="75" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE57F" />
            <stop offset="40%" stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#8C6D0F" />
          </linearGradient>
          <linearGradient id="logo-silver" x1="50" y1="15" x2="50" y2="75" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="35%" stopColor="#BFC5CE" />
            <stop offset="100%" stopColor="#4A525E" />
          </linearGradient>
        </defs>
        <path d="M47,15 L18,72 L36,72 L46,62 L38,62 L48,32 Z" fill="url(#logo-silver)" />
        <path d="M52,22 L82,72 L62,72 L54,62 L62,62 L52,42 Z" fill="url(#logo-silver)" />
        <path d="M50,35 L54,72 L46,72 Z" fill="url(#logo-gold)" />
      </svg>
    );

    return (
        <div className="min-h-screen bg-[#0B0F14] flex items-center justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] text-white relative overflow-hidden">
            {/* Dotted Andros Logo background */}
            <TechWorldMap rotationIndex={1} total={7} />

            <Card className="w-full max-w-md bg-[#0B1118]/85 border-border text-white relative z-10 shadow-2xl backdrop-blur-md">
                <CardHeader className="text-center">
                    <div className="mx-auto w-[78px] h-[78px] rounded-xl border border-border bg-background flex items-center justify-center mb-4 p-2 overflow-hidden">
                        <img src="/brand/andros-mark.svg" alt="ANDROS Logo" className="w-full h-full object-contain animate-pulse" />
                    </div>
                    <CardTitle className="text-xl font-black uppercase tracking-wider text-white">ANDROS AI</CardTitle>
                    <CardDescription className="text-gray-400">
                        {step === 'login' ? 'Acesse sua conta' : step === 'register' ? 'Crie sua conta gratuita' : step === 'forgot' ? (isCreatingPasswordForSocialAccount ? 'Defina sua senha' : 'Recuperação de Conta') : step === 'reset' ? 'Nova Senha' : 'Confirme sua identidade'}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {step === 'login' && (
                        <form onSubmit={handleLogin} className="space-y-4">
                            <Button
                                type="button"
                                variant="outline"
                                className="w-full border-[#30363d] bg-white text-black hover:bg-gray-200"
                                onClick={handleGoogleLogin}
                                disabled={isLoading}
                            >
                                <Chrome className="mr-2 w-5 h-5 text-[#4285F4]" /> {isLoading ? 'Aguarde...' : 'Continuar com Google'}
                            </Button>

                            <div className="relative flex py-2 items-center">
                                <div className="flex-grow border-t border-[#30363d]"></div>
                                <span className="flex-shrink mx-4 text-gray-500 text-sm">ou e-mail</span>
                                <div className="flex-grow border-t border-[#30363d]"></div>
                            </div>

                            <div className="space-y-2">
                                <div className="relative text-white">
                                    <Mail className="absolute left-3 top-3 w-5 h-5 text-gray-500" />
                                    <Input
                                        type="email"
                                        placeholder="seu@email.com"
                                        className="pl-10 bg-[#0d1117] border-[#30363d] text-white"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="relative text-white">
                                    <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-500" />
                                    <Input
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Sua senha"
                                        className="pl-10 pr-10 bg-[#0d1117] border-[#30363d] text-white"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-3 text-gray-500 hover:text-gray-300 transition-colors"
                                    >
                                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                    </button>
                                </div>
                            </div>
                            <Button type="submit" className="w-full bg-[#4CAF50] hover:bg-[#45a049]" disabled={isLoading}>
                                {isLoading ? 'Verificando...' : 'Entrar'} <LogIn className="ml-2 w-5 h-5" />
                            </Button>
                            <div className="flex justify-between items-center text-sm mt-2">
                                <button type="button" onClick={() => { setIsCreatingPasswordForSocialAccount(false); setStep('forgot'); }} className="text-gray-400 hover:text-white transition-colors">
                                    Esqueci minha senha
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => { setIsCreatingPasswordForSocialAccount(true); setPassword(''); setConfirmPassword(''); setStep('forgot'); }}
                                className="w-full text-center text-xs text-gray-500 hover:text-[#4CAF50] transition-colors"
                                disabled={isLoading}
                            >
                                Entrou com Google antes? Definir senha
                            </button>
                            <Button
                                type="button"
                                variant="link"
                                className="w-full text-[#4CAF50]"
                                onClick={() => setStep('register')}
                                disabled={isLoading}
                            >
                                Não tem conta? Criar agora
                            </Button>
                        </form>
                    )}

                    {step === 'register' && (
                        <form onSubmit={handleRegister} className="space-y-4">
                            <div className="space-y-2">
                                <Input
                                    placeholder="Nome Completo"
                                    className="bg-[#0d1117] border-[#30363d] text-white"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    required
                                />
                                <Input
                                    type="email"
                                    placeholder="seu@email.com"
                                    className="bg-[#0d1117] border-[#30363d] text-white"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                />
                                <div className="relative">
                                    <Input
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Crie uma senha (mín. 6 chars)"
                                        className="bg-[#0d1117] border-[#30363d] text-white pr-10"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-3 text-gray-500 hover:text-gray-300 transition-colors"
                                    >
                                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                    </button>
                                </div>
                                <div className="relative">
                                    <Input
                                        type={showConfirmPassword ? "text" : "password"}
                                        placeholder="Confirme sua senha"
                                        className="bg-[#0d1117] border-[#30363d] text-white pr-10"
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                        className="absolute right-3 top-3 text-gray-500 hover:text-gray-300 transition-colors"
                                    >
                                        {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                    </button>
                                </div>
                            </div>
                            <Button type="submit" className="w-full bg-[#4CAF50] hover:bg-[#45a049]" disabled={isLoading}>
                                {isLoading ? 'Criando...' : 'Cadastrar'} <UserPlus className="ml-2 w-5 h-5" />
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                className="w-full text-gray-400"
                                onClick={() => setStep('login')}
                                disabled={isLoading}
                            >
                                <ArrowLeft className="mr-2 w-4 h-4" /> Voltar ao Login
                            </Button>
                        </form>
                    )}

                    {step === 'otp' && (
                        <form onSubmit={handleVerifyOTP} className="space-y-6">
                            <div className="text-center space-y-2">
                                <MailWarning className="mx-auto w-12 h-12 text-yellow-500 animate-pulse" />
                                <p className="text-sm text-gray-400">
                                    Enviamos um código para <br/>
                                    <span className="text-white font-medium">{email}</span>
                                </p>
                            </div>
                            <Input
                                type="text"
                                placeholder="000000"
                                maxLength={6}
                                className="text-center text-3xl tracking-[15px] font-bold h-16 bg-[#0d1117] border-[#30363d] text-white"
                                value={otpCode}
                                onChange={(e) => setOtpCode(e.target.value)}
                                required
                            />
                            <div className="space-y-2">
                                <Button type="submit" className="w-full bg-[#4CAF50] hover:bg-[#45a049]" disabled={isLoading}>
                                    {isLoading ? 'Validando...' : 'Confirmar Código'}
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="w-full text-sm text-[#4CAF50] disabled:text-gray-600"
                                    onClick={handleResendOTP}
                                    disabled={isLoading || resendTimer > 0}
                                >
                                    {resendTimer > 0 ? `Reenviar em ${resendTimer}s` : 'Reenviar Código'}
                                </Button>
                            </div>
                        </form>
                    )}
                    {step === 'forgot' && (
                        <form onSubmit={handleForgotPassword} className="space-y-4">
                            <div className="text-center space-y-2 mb-6">
                                <ShieldCheck className="mx-auto w-12 h-12 text-blue-500" />
                                <p className="text-sm text-gray-400">
                                    {isCreatingPasswordForSocialAccount
                                        ? 'Confirme seu e-mail para ativar o acesso por senha nesta conta.'
                                        : 'Insira seu e-mail para receber um código de recuperação.'}
                                </p>
                            </div>
                            <div className="relative text-white">
                                <Mail className="absolute left-3 top-3 w-5 h-5 text-gray-500" />
                                <Input
                                    type="email"
                                    placeholder="seu@email.com"
                                    className="pl-10 bg-[#0d1117] border-[#30363d] text-white"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                />
                            </div>
                            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isLoading}>
                                {isLoading ? 'Enviando...' : isCreatingPasswordForSocialAccount ? 'Enviar código para definir senha' : 'Enviar Código'}
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                className="w-full text-gray-400 mt-2"
                                onClick={() => setStep('login')}
                                disabled={isLoading}
                            >
                                <ArrowLeft className="mr-2 w-4 h-4" /> Voltar ao Login
                            </Button>
                        </form>
                    )}

                    {step === 'reset' && (
                        <form onSubmit={handleResetPassword} className="space-y-4">
                            <div className="text-center space-y-2 mb-6">
                                <ShieldCheck className="mx-auto w-12 h-12 text-blue-500" />
                                <p className="text-sm text-gray-400">
                                    Informe o código recebido em <span className="text-white font-medium">{email}</span> e {isCreatingPasswordForSocialAccount ? 'crie sua senha de acesso.' : 'crie uma nova senha.'}
                                </p>
                            </div>
                            <Input
                                type="text"
                                placeholder="Código de 6 dígitos"
                                maxLength={6}
                                className="text-center text-2xl tracking-[10px] font-bold h-14 bg-[#0d1117] border-[#30363d] text-white"
                                value={otpCode}
                                onChange={(e) => setOtpCode(e.target.value)}
                                required
                            />
                            <div className="relative">
                                <Input
                                    type={showPassword ? "text" : "password"}
                                    placeholder="Nova senha"
                                    className="bg-[#0d1117] border-[#30363d] text-white pr-10"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-3 text-gray-500 hover:text-gray-300 transition-colors"
                                >
                                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                </button>
                            </div>
                            <div className="relative">
                                <Input
                                    type={showConfirmPassword ? "text" : "password"}
                                    placeholder="Confirme a nova senha"
                                    className="bg-[#0d1117] border-[#30363d] text-white pr-10"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    className="absolute right-3 top-3 text-gray-500 hover:text-gray-300 transition-colors"
                                >
                                    {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                </button>
                            </div>
                            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isLoading}>
                                {isLoading ? 'Salvando...' : 'Atualizar senha'}
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                className="w-full text-gray-400 mt-2"
                                onClick={() => setStep('login')}
                                disabled={isLoading}
                            >
                                <ArrowLeft className="mr-2 w-4 h-4" /> Voltar ao Login
                            </Button>
                        </form>
                    )}


                </CardContent>
            </Card>
        </div>
    );
};

export default Login;
