import Link from "next/link";

export default function LandingNav() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 border-b border-white/10 bg-[#0a0a0a]/80 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="h-8 w-8 rounded-lg bg-white flex items-center justify-center shadow-sm">
            <span className="text-[#0a0a0a] font-black text-sm tracking-tight">
              FF
            </span>
          </div>
          <span className="font-bold text-white text-lg tracking-tight">
            FreightFlow
          </span>
        </Link>

        {/* Links */}
        <div className="hidden md:flex items-center gap-8">
          {["How it works", "For Carriers", "Security"].map((link) => (
            <span
              key={link}
              className="text-sm text-white/60 hover:text-white transition-colors cursor-pointer"
            >
              {link}
            </span>
          ))}
        </div>

        {/* CTAs */}
        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="text-sm text-white/70 hover:text-white transition-colors px-3 py-1.5"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="text-sm bg-white text-[#0a0a0a] font-semibold px-4 py-2 rounded-lg hover:bg-white/90 transition-colors"
          >
            Get started free
          </Link>
        </div>
      </nav>
    </header>
  );
}
