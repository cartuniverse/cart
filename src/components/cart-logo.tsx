/**
 * Logo de Cart.
 * - Por defecto cambia solo con el tema (clase `dark` en <html>):
 *   modo oscuro → letras blancas (logo-dark.jpg, mix-blend `screen`),
 *   modo claro → letras negras (logo-light.jpg, mix-blend `multiply`).
 *   El mix-blend vuelve transparente el fondo del JPG. Todo por CSS, sin parpadeo.
 * - `variant="dark"` fuerza siempre la versión blanca (para superficies negras fijas, como el login).
 * El JPG es cuadrado con mucho margen: se recorta en una franja central.
 */
export function CartLogo({
  className = "h-12 w-44",
  alt = "Cart",
  variant = "auto",
}: {
  className?: string;
  alt?: string;
  variant?: "auto" | "dark";
}) {
  const imgBase =
    "absolute left-1/2 top-1/2 w-[112%] max-w-none -translate-x-1/2 -translate-y-1/2";
  return (
    <div className={`relative overflow-hidden ${className}`}>
      {variant === "auto" && (
        <img
          src="/logo-light.jpg"
          alt={alt}
          className={`${imgBase} mix-blend-multiply dark:hidden`}
        />
      )}
      <img
        src="/logo-dark.jpg"
        alt={alt}
        className={`${imgBase} mix-blend-screen ${
          variant === "auto" ? "hidden dark:block" : ""
        }`}
      />
    </div>
  );
}
