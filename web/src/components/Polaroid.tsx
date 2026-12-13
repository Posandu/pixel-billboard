/** The real board, photographed on the desk: proof the screen on this page exists. */
export function Polaroid({ className, caption = "The real one" }: { className?: string; caption?: string }) {
  return (
    <figure className={`polaroid ${className ?? ""}`}>
      <img src="/real-screen.webp" width={900} height={965} alt="The actual SSD1306 OLED on a wooden desk, wired up and showing the Arc logo" decoding="async" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
