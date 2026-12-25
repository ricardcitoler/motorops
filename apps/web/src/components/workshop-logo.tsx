/** Workshop logo on white (it is stored without transparency), so that it reads the same in light and dark. */
export function WorkshopLogo({ src, name }: { src: string; name: string }) {
  // It needs the session cookie: next/image would request it from the server, without it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={name} className="h-full max-w-44 rounded-md bg-white object-contain p-1 ring-1 ring-border" />;
}
