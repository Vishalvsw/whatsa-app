import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface PhasePlaceholderProps {
  title: string;
  phaseLabel: string;
  description: string;
  deliverables: string[];
}

export function PhasePlaceholderPage({
  title,
  phaseLabel,
  description,
  deliverables,
}: PhasePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            {phaseLabel}
          </div>
          <h1 className="text-xl font-semibold text-slate-900 mt-1">{title}</h1>
        </div>
        <Link
          to="/app/overview"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Overview
        </Link>
      </div>

      <Card className="border-slate-200">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-700" />
            Scheduled in Roadmap
          </CardTitle>
          <CardDescription className="text-xs">{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="text-xs font-medium text-slate-700">Planned capabilities:</div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
            {deliverables.map((item) => (
              <li key={item} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                {item}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
