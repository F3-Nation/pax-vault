import { Card, CardBody, CardHeader } from "@heroui/card";
import { Divider } from "@heroui/divider";
import type { ReactNode } from "react";

/** Titled card shared by every section of the org pages. */
export function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card
      as="section"
      aria-label={title}
      className="bg-background/60 dark:bg-default-100/50"
      shadow="md"
    >
      <CardHeader className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 lg:min-h-16">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">{title}</h2>
          {description && (
            <p className="text-sm text-[var(--muted)]">{description}</p>
          )}
        </div>
        {action}
      </CardHeader>
      <Divider />
      <CardBody className="px-4 py-4 sm:px-6">{children}</CardBody>
    </Card>
  );
}

/** Button and link style for the period and chart switches. */
export function segmentClass(selected: boolean): string {
  return `inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
    selected
      ? "border-primary bg-primary font-semibold text-primary-foreground"
      : "border-default-200 hover:bg-default-100"
  }`;
}
