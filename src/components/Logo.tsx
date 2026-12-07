// Logo AJS (PNG transparan 4x, dirancang untuk permukaan gelap).
// Ganti file public/logo.png dengan versi SVG/PNG resolusi lebih tinggi kapan saja tanpa ubah kode.
export default function Logo({ className = "h-10" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/logo.png" alt="Ada Jalan Saudara" className={`${className} w-auto select-none`} draggable={false} />
  );
}
