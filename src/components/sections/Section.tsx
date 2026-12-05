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
    <Reveal className={`mb-12 max-w-2xl ${center ? "mx-auto text-center" : ""}`}>
      <p className={`text-eyebrow mb-4 flex items-center gap-2.5 text-subtle ${center ? "justify-center" : ""}`}>
        <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
        {eyebrow}
      </p>
      <h2 className="text-h2 text-ink">{title}</h2>
      {lead && <p className="text-lead mt-4">{lead}</p>}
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
    <section id={id} className={`mx-auto max-w-6xl scroll-mt-24 px-5 py-20 sm:px-6 md:py-32 ${className}`}>
      {children}
    </section>
  );
}
