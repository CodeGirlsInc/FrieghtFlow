'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { templatesApi, type ShipmentTemplate, type TemplateFields } from '../../lib/api/templates.api';
import { getErrorMessage } from '../../lib/api/client';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

export function TemplateBar({ getFields, onApply }: {
  getFields: () => TemplateFields;
  onApply: (template: ShipmentTemplate) => void;
}) {
  const [templates, setTemplates] = useState<ShipmentTemplate[]>([]);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    (async () => {
      try {
        setTemplates((await templatesApi.list()) ?? []);
      } catch {
        // Templates are optional; the form works without them.
      }
    })();
  }, []);

  const choose = (id: string) => {
    setSelected(id);
    const template = templates.find((t) => t.id === id);
    if (template) onApply(template);
  };

  const save = async () => {
    try {
      const created = await templatesApi.create({ ...getFields(), name: name.trim() });
      setTemplates((prev) => [...prev, created]);
      setName('');
      toast.success('Template saved.');
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Could not save the template.');
    }
  };

  const remove = async () => {
    try {
      await templatesApi.remove(selected);
      setTemplates((prev) => prev.filter((t) => t.id !== selected));
      setSelected('');
    } catch (err) {
      toast.error(getErrorMessage(err) ?? 'Could not delete the template.');
    }
  };

  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <select
        aria-label="Start from a template"
        value={selected}
        onChange={(e) => choose(e.target.value)}
        className="rounded-md border border-input bg-background px-2 text-sm"
      >
        <option value="">Start from a template…</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>{t.name}</option>
        ))}
      </select>
      {selected && (
        <Button type="button" size="sm" variant="ghost" onClick={remove}>Delete template</Button>
      )}
      <Input aria-label="Template name" placeholder="Template name" value={name} onChange={(e) => setName(e.target.value)} className="w-44" />
      <Button type="button" size="sm" variant="outline" disabled={!name.trim()} onClick={save}>
        Save as template
      </Button>
    </div>
  );
}
