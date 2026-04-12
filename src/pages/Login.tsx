import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '@/lib/auth-api';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Mail, Lock, LogIn, ShieldCheck, MailWarning, Chrome, UserPlus, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [name, setName] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [step, setStep] = useState<'login' | 'otp' | 'register'>('login');
    const [isLoading, setIsLoading] = useState(false);
    const [resendTimer, setResendTimer] = useState(0);
    const { setUser } = useAuth();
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

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading) return;
        setIsLoading(true);
        try {
            const res = await authApi.login(email, password);
            if (res.requireOTP) {
                await authApi.sendOTP(email);
                setStep('otp');
                setResendTimer(60);
                toast({ title: "Código Enviado!", description: "Verifique seu e-mail." });
            } else if (res.error) {
                toast({ variant: "destructive", title: "Erro no Login", description: res.error });
            }
        } catch (err) {
            toast({ variant: "destructive", title: "Falha na conexão", description: "O servidor parece estar offline." });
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
            const res = await authApi.register(email, password, name);
            if (res.success) {
                setStep('otp');
                setResendTimer(60);
                toast({ title: "Conta Criada!", description: "Insira o código enviado ao seu e-mail." });
            } else {
                toast({ variant: "destructive", title: "Erro", description: res.error || "Falha ao registrar." });
            }
        } catch (err) {
            toast({ variant: "destructive", title: "Erro", description: "Falha na conexão com o servidor." });
        } finally {
            setIsLoading(false);
        }
    };

    const handleResendOTP = async () => {
        if (resendTimer > 0 || isLoading) return;
        setIsLoading(true);
        try {
            await authApi.sendOTP(email);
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
            // No Android real, o plugin lança erro se o Play Services não estiver disponível
            const result = await FirebaseAuthentication.signInWithGoogle();
            const user = result.user;

            if (user && user.email) {
                const res = await authApi.googleLogin({
                    email: user.email,
                    name: user.displayName || 'Google User',
                    photo: user.photoUrl
                });

                if (res.success) {
                    setUser(res.user);
                    toast({ title: "Sucesso!", description: `Bem-vindo, ${user.displayName}` });
                    navigate('/');
                }
            }
        } catch (error: any) {
            console.error('Google Auth Error:', error);
            const msg = error.message?.includes('GooglePlayServicesNotAvailableException')
                ? "Google Play Services não disponível ou desatualizado."
                : "Falha ao autenticar com Google. Tente novamente.";

            toast({ variant: "destructive", title: "Erro no Google", description: msg });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#0d1117] flex items-center justify-center p-4">
            <Card className="w-full max-w-md bg-[#161b22] border-[#30363d] text-white">
                <CardHeader className="text-center">
                    <div className="mx-auto bg-[#4CAF50]/10 p-3 rounded-full w-fit mb-4">
                        <ShieldCheck className="w-10 h-10 text-[#4CAF50]" />
                    </div>
                    <CardTitle className="text-2xl font-bold">Alpha Spark Scan</CardTitle>
                    <CardDescription className="text-gray-400">
                        {step === 'login' ? 'Acesse sua conta' : step === 'register' ? 'Crie sua conta gratuita' : 'Confirme sua identidade'}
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
                                <Chrome className="mr-2 w-5 h-5 text-[#4285F4]" /> Continuar com Google
                            </Button>

                            <div className="relative flex py-2 items-center">
                                <div className="flex-grow border-t border-[#30363d]"></div>
                                <span className="flex-shrink mx-4 text-gray-500 text-sm">ou e-mail</span>
                                <div className="flex-grow border-t border-[#30363d]"></div>
                            </div>

                            <div className="space-y-2">
                                <div className="relative">
                                    <Mail className="absolute left-3 top-3 w-5 h-5 text-gray-500" />
                                    <Input
                                        type="email"
                                        placeholder="seu@email.com"
                                        className="pl-10 bg-[#0d1117] border-[#30363d]"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-500" />
                                    <Input
                                        type="password"
                                        placeholder="Sua senha"
                                        className="pl-10 bg-[#0d1117] border-[#30363d]"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>
                            <Button type="submit" className="w-full bg-[#4CAF50] hover:bg-[#45a049]" disabled={isLoading}>
                                {isLoading ? 'Verificando...' : 'Entrar'} <LogIn className="ml-2 w-5 h-5" />
                            </Button>
                            <Button
                                type="button"
                                variant="link"
                                className="w-full text-[#4CAF50]"
                                onClick={() => setStep('register')}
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
                                    className="bg-[#0d1117] border-[#30363d]"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    required
                                />
                                <Input
                                    type="email"
                                    placeholder="seu@email.com"
                                    className="bg-[#0d1117] border-[#30363d]"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                />
                                <Input
                                    type="password"
                                    placeholder="Crie uma senha (mín. 6 chars)"
                                    className="bg-[#0d1117] border-[#30363d]"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                                <Input
                                    type="password"
                                    placeholder="Confirme sua senha"
                                    className="bg-[#0d1117] border-[#30363d]"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                />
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
                                className="text-center text-3xl tracking-[15px] font-bold h-16 bg-[#0d1117] border-[#30363d]"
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
                                <Button
                                    type="button"
                                    variant="link"
                                    className="w-full text-gray-500 text-xs"
                                    onClick={() => setStep('login')}
                                    disabled={isLoading}
                                >
                                    Usar outro e-mail
                                </Button>
                            </div>
                        </form>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};

export default Login;
