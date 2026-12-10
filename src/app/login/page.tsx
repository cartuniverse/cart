"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signIn } from "@/lib/auth";
import { CartLogo } from "@/components/cart-logo";

/**
 * Opacidad del panel negro del login (0 = transparente, 1 = negro sólido).
 * Es el único valor que hay que tocar: el degradado de transición se ajusta solo.
 */
const PANEL_OPACITY = 0.8;
/** Desenfoque (px) del video detrás del panel. */
const PANEL_BLUR = 10;

const VIDEOS = [
  "/login-videos/bg-1.mp4",
  "/login-videos/bg-2.mp4",
  "/login-videos/bg-3.mp4",
];

/** Segundos de solapamiento entre un video y el siguiente. */
const FADE_SECONDS = 1.6;
/** Duración máxima que se muestra cada video antes de pasar al siguiente. */
const MAX_SECONDS = 12;

function VideoBackground() {
  const [active, setActive] = useState(0);
  const [cycle, setCycle] = useState(0);
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const advancing = useRef(false);

  const next = (i: number) => (i + 1) % VIDEOS.length;

  const advance = useCallback(
    (from: number) => {
      if (advancing.current) return;
      advancing.current = true;
      const to = next(from);
      const nextEl = refs.current[to];
      if (nextEl) {
        nextEl.currentTime = 0;
        nextEl.play().catch(() => {});
      }
      setActive(to);
      setCycle((c) => c + 1);
      // Pausa el video anterior cuando ya terminó de desvanecerse.
      window.setTimeout(() => {
        refs.current[from]?.pause();
        advancing.current = false;
      }, FADE_SECONDS * 1000 + 200);
    },
    []
  );

  // Arranca el primero.
  useEffect(() => {
    refs.current[0]?.play().catch(() => {});
  }, []);

  const handleTime = (i: number) => {
    if (i !== active) return;
    const el = refs.current[i];
    if (!el || !el.duration) return;
    const limit = Math.min(el.duration, MAX_SECONDS);
    if (el.currentTime >= limit - FADE_SECONDS) advance(i);
  };

  return (
    <div className="absolute inset-0 overflow-hidden bg-black" aria-hidden>
      {VIDEOS.map((src, i) => {
        const isActive = i === active;
        const isNext = i === next(active);
        return (
          <video
            key={src}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className={`login-kenburns absolute inset-0 h-full w-full object-cover transition-opacity ease-in-out will-change-[opacity,transform] ${
              isActive ? "opacity-100" : "opacity-0"
            }`}
            style={{
              transitionDuration: `${FADE_SECONDS * 1000}ms`,
              animation: "login-kenburns 22s ease-in-out infinite alternate",
            }}
            src={src}
            muted
            playsInline
            preload={isActive || isNext ? "auto" : "metadata"}
            onTimeUpdate={() => handleTime(i)}
            onEnded={() => i === active && advance(i)}
          />
        );
      })}

      {/* Oscurecido + viñeta para que el formulario siempre sea legible */}
      <div className="absolute inset-0 bg-black/20" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.55) 100%)",
        }}
      />
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent" />

      {/* Indicador de video */}
      <div className="absolute bottom-8 left-8 z-10 flex items-center gap-2">
        {VIDEOS.map((_, i) => (
          <div
            key={i}
            className="h-[3px] w-10 overflow-hidden rounded-full bg-white/25"
          >
            {i === active && (
              <div
                key={cycle}
                className="h-full origin-left bg-white/90"
                style={{
                  animation: `login-progress ${MAX_SECONDS}s linear forwards`,
                }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Estrellas con posiciones deterministas (sin Math.random, para no romper la hidratación). */
const STARS = Array.from({ length: 90 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    // Redondeado: Math.sin puede diferir en el último decimal entre servidor y navegador.
    return Math.round((x - Math.floor(x)) * 100) / 100;
  };
  return {
    left: r(1) * 100,
    top: r(2) * 100,
    size: 1 + r(3) * 1.8,
    delay: r(4) * 6,
    duration: 3 + r(5) * 4,
    sparkle: i % 14 === 0,
  };
});

function StarField() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {/* Resplandor tenue para dar profundidad */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 80% 0%, rgba(255,255,255,0.07), transparent 70%)",
        }}
      />
      {STARS.map((s, i) =>
        s.sparkle ? (
          <svg
            key={i}
            className="absolute text-white"
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: 14 + s.size * 4,
              height: 14 + s.size * 4,
              animation: `login-twinkle ${s.duration}s ease-in-out ${s.delay}s infinite`,
            }}
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 0c.6 7.2 4.8 11.4 12 12-7.2.6-11.4 4.8-12 12-.6-7.2-4.8-11.4-12-12C7.2 11.4 11.4 7.2 12 0z" />
          </svg>
        ) : (
          <span
            key={i}
            className="absolute rounded-full bg-white"
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              animation: `login-twinkle ${s.duration}s ease-in-out ${s.delay}s infinite`,
            }}
          />
        )
      )}
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [loading, setLoading] = useState(false);

  // Con Cache Components, Next conserva la página /login oculta al navegar a "/".
  // Al volver (por ejemplo tras "Salir") el estado seguiría en "Entrando...", así que se reinicia.
  const pathname = usePathname();
  useEffect(() => {
    if (pathname === "/login") {
      setLoading(false);
      setError(null);
      setPassword("");
      setShowPassword(false);
    }
  }, [pathname]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error } = await signIn(email.trim(), password);

    if (error) {
      setError(
        error === "Supabase no configurado"
          ? "La conexión con el servidor no está configurada. Avisa al administrador."
          : "Credenciales inválidas. Verifica tu correo y contraseña."
      );
      setShakeKey((k) => k + 1);
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  };

  const rise = (delay: number): React.CSSProperties => ({
    animation: `login-rise 0.8s cubic-bezier(0.22,1,0.36,1) ${delay}s both`,
  });

  const inputClass =
    "h-12 w-full rounded-xl border border-white/15 bg-white/[0.05] px-4 text-[14px] text-white outline-none transition placeholder:text-white/35 hover:border-white/30 focus:border-white/70 focus:bg-white/[0.09] focus:shadow-[0_0_0_4px_rgba(255,255,255,0.08)]";

  return (
    <div className="relative flex h-screen w-screen justify-end overflow-hidden">
      <VideoBackground />

      {/* Panel derecho: el login, negro sólido con estrellas */}
      <div
        className="relative z-10 flex h-full w-full flex-col lg:w-[480px] xl:w-[520px]"
        style={{
          animation: "login-slide-right 0.9s cubic-bezier(0.22,1,0.36,1) both",
          backgroundColor: `rgba(0,0,0,${PANEL_OPACITY})`,
          backdropFilter: `blur(${PANEL_BLUR}px)`,
          WebkitBackdropFilter: `blur(${PANEL_BLUR}px)`,
        }}
      >
        {/* Transición continua video → panel: el blur y el tinte crecen hasta
            igualar exactamente los del panel, así no hay línea de corte. */}
        <div className="pointer-events-none absolute right-full top-0 hidden h-full w-[420px] lg:block">
          {[
            { blur: PANEL_BLUR * 0.1, from: 0 },
            { blur: PANEL_BLUR * 0.22, from: 40 },
            { blur: PANEL_BLUR * 0.36, from: 80 },
            { blur: PANEL_BLUR * 0.57, from: 120 },
            { blur: PANEL_BLUR * 0.8, from: 170 },
            { blur: PANEL_BLUR, from: 230 },
          ].map(({ blur, from }) => (
            <div
              key={from}
              className="absolute inset-0"
              style={{
                backdropFilter: `blur(${blur}px)`,
                WebkitBackdropFilter: `blur(${blur}px)`,
                maskImage: `linear-gradient(to right, transparent ${from}px, #000 ${Math.min(from + 190, 420)}px)`,
                WebkitMaskImage: `linear-gradient(to right, transparent ${from}px, #000 ${Math.min(from + 190, 420)}px)`,
              }}
            />
          ))}
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(to right, rgba(0,0,0,0) 0px, rgba(0,0,0,${PANEL_OPACITY * 0.15}) 100px, rgba(0,0,0,${PANEL_OPACITY * 0.5}) 220px, rgba(0,0,0,${PANEL_OPACITY * 0.82}) 330px, rgba(0,0,0,${PANEL_OPACITY}) 420px)`,
            }}
          />
        </div>
        <StarField />

        <div className="relative flex flex-1 flex-col justify-center px-8 sm:px-14">
          <div style={rise(0.25)}>
            <CartLogo variant="dark" className="-ml-3 h-16 w-60" alt="Cart" />
          </div>

          <div className="mt-10" style={rise(0.35)}>
            <h1 className="text-[28px] font-bold tracking-tight text-white">
              Bienvenido de nuevo
            </h1>
            <p className="mt-1.5 text-[14px] text-white/60">
              Inicia sesión para entrar a tu espacio de trabajo.
            </p>
          </div>

          <div
            key={shakeKey}
            style={
              shakeKey > 0 ? { animation: "login-shake 0.45s ease-in-out" } : undefined
            }
          >
            <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
              <div className="flex flex-col gap-1.5" style={rise(0.45)}>
                <label
                  htmlFor="login-email"
                  className="text-[12px] font-medium text-white/60"
                >
                  Correo
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  placeholder="nombre@empresa.com"
                />
              </div>

              <div className="flex flex-col gap-1.5" style={rise(0.55)}>
                <label
                  htmlFor="login-password"
                  className="text-[12px] font-medium text-white/60"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                    onKeyDown={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                    onBlur={() => setCapsLock(false)}
                    className={`${inputClass} pr-12`}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-white/40 transition hover:bg-white/10 hover:text-white"
                  >
                    {showPassword ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
                {capsLock && (
                  <p className="text-[11px] text-amber-300">
                    Bloq Mayús está activado
                  </p>
                )}
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-accent-red/30 bg-accent-red/10 px-3 py-2 text-[12px] text-accent-red"
                >
                  {error}
                </p>
              )}

              <div style={rise(0.65)}>
                <button
                  type="submit"
                  disabled={loading}
                  className="group/btn relative flex h-12 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl bg-white text-[14px] font-semibold text-black transition hover:scale-[1.02] hover:shadow-[0_10px_40px_-8px_rgba(255,255,255,0.45)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:scale-100"
                >
                  <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-black/10 to-transparent transition-transform duration-700 group-hover/btn:translate-x-full" />
                  {loading ? (
                    <>
                      <span
                        className="h-4 w-4 rounded-full border-2 border-current border-t-transparent"
                        style={{ animation: "login-spin 0.7s linear infinite" }}
                      />
                      Entrando...
                    </>
                  ) : (
                    <>
                      Entrar
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="transition-transform group-hover/btn:translate-x-1"
                      >
                        <path d="M5 12h14" />
                        <path d="m12 5 7 7-7 7" />
                      </svg>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>

        <p className="relative px-8 pb-6 text-[11px] text-white/40 sm:px-14">
          © Cart · Acceso solo para el equipo
        </p>
      </div>
    </div>
  );
}
