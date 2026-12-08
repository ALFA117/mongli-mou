import { Reveal } from "@/components/ui/Reveal";

export function SectionHead({
  eyebrow,
  title,
  lead,
  center,
}: {
  eyebrow: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
  center?: boolean;
}) {
  return (
    <Reveal className={`mb-7 max-w-2xl md:mb-9 ${center ? "mx-auto text-center" : ""}`}>
      <p className={`text-eyebrow mb-3 flex items-center gap-2.5 text-subtle ${center ? "justify-center" : ""}`}>
        <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
        {eyebrow}
      </p>
      <h2 className="text-h2 text-ink">{title}</h2>
      {lead && <p className="text-lead mt-3">{lead}</p>}
    </Reveal>
  );
}

export function Section({
  id,
  children,
  className = "",
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`mx-auto max-w-6xl scroll-mt-36 px-5 py-12 sm:px-6 md:py-16 ${className}`}>
      {children}
    </section>
  );
}
