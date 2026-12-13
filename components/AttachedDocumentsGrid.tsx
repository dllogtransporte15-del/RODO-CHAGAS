import React from 'react';
import { FileText, Paperclip, Eye, Trash2 } from 'lucide-react';
import { getShipmentAttachmentUrl } from '../lib/db';

interface AttachedDocumentsGridProps {
  documentsEntries: [string, string[]][];
  shipmentId: string;
  onDeleteAttachment?: (shipmentId: string, url: string) => void;
  canDelete?: boolean;
}

const getFileNameAndExt = (url: string, idx: number): { fileName: string; ext: string; isUrl: boolean } => {
  const isUrl = typeof url === 'string' && url.startsWith('http');
  if (typeof url !== 'string') {
    return { fileName: `Anexo ${idx + 1}`, ext: 'ARQ', isUrl: false };
  }

  let fileName = '';
  if (url.includes('?name=')) {
    fileName = decodeURIComponent(url.split('?name=')[1]);
  } else {
    const cleanUrl = url.split('?')[0];
    const urlParts = cleanUrl.split('/');
    const lastSegment = decodeURIComponent(urlParts[urlParts.length - 1] || '');
    const underscoreParts = lastSegment.split('_');
    fileName = underscoreParts.length >= 3 ? underscoreParts.slice(2).join('_') : lastSegment || `Anexo ${idx + 1}`;
  }

  const cleanName = fileName.split('?')[0];
  const dotIdx = cleanName.lastIndexOf('.');
  const rawExt = dotIdx !== -1 ? cleanName.slice(dotIdx + 1).toUpperCase().slice(0, 4) : 'ARQ';

  return { fileName, ext: rawExt || 'ARQ', isUrl };
};

const getExtBadgeClasses = (ext: string): string => {
  if (ext === 'PDF') {
    return 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30';
  }
  if (['PNG', 'JPG', 'JPEG', 'WEBP', 'GIF'].includes(ext)) {
    return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
  }
  if (ext === 'XML') {
    return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
  }
  return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
};

const AttachedDocumentsGrid: React.FC<AttachedDocumentsGridProps> = ({
  documentsEntries,
  shipmentId,
  onDeleteAttachment,
  canDelete = false,
}) => {
  if (!documentsEntries || documentsEntries.length === 0) {
    return (
      <div className="text-center py-8 text-sm text-gray-400 dark:text-gray-500 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
        Nenhum documento anexado a este embarque.
      </div>
    );
  }

  const statusDocuments = documentsEntries.filter(([docType]) => docType !== 'Arquivos Iniciais');
  const creationDocuments = documentsEntries.filter(([docType]) => docType === 'Arquivos Iniciais');

  const renderCategoryGrid = (entries: [string, string[]][]) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {entries.map(([category, urls]) => {
        const fileList = Array.isArray(urls) ? urls : [];
        return (
          <div
            key={category}
            className="rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-900/60 p-3 flex flex-col gap-2 shadow-xs"
          >
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
              <span className="text-xs font-bold text-gray-800 dark:text-gray-100 truncate" title={category}>
                {category}:
              </span>
            </div>

            <div className="space-y-1.5">
              {fileList.map((url, idx) => {
                const { fileName, ext, isUrl } = getFileNameAndExt(url, idx);
                const targetUrl = isUrl ? getShipmentAttachmentUrl(url) : '';

                return (
                  <div
                    key={`${category}-${idx}`}
                    className="flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-700/80 bg-gray-50 dark:bg-gray-800/80 px-2.5 py-1.5"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span
                      className="text-xs text-gray-700 dark:text-gray-200 truncate flex-1 min-w-0"
                      title={fileName}
                    >
                      {fileName}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 leading-none ${getExtBadgeClasses(ext)}`}
                    >
                      {ext}
                    </span>

                    {isUrl ? (
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold transition-colors shrink-0"
                        title={`Visualizar ${fileName}`}
                      >
                        <Eye className="w-3 h-3" />
                        <span>Ver Dados</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          alert(
                            `O anexo "${fileName}" é uma referência antiga/mock e não possui arquivo físico salvo no servidor.`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-600/90 hover:bg-amber-600 text-white text-[11px] font-semibold transition-colors shrink-0"
                        title="Arquivo não armazenado no servidor"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Ver Dados</span>
                      </button>
                    )}

                    {canDelete && onDeleteAttachment && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Tem certeza que deseja excluir o anexo "${fileName}"?`)) {
                            onDeleteAttachment(shipmentId, url);
                          }
                        }}
                        className="p-1 text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors shrink-0"
                        title="Excluir Anexo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-900/40 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700/80 bg-white/80 dark:bg-gray-800/80">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-blue-500" />
          <h3 className="text-sm font-bold text-gray-800 dark:text-white">Documentos Anexados</h3>
        </div>
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
          {documentsEntries.length} {documentsEntries.length === 1 ? 'categoria' : 'categorias'}
        </span>
      </div>

      <div className="p-4 space-y-5">
        {statusDocuments.length > 0 && (
          <div className="space-y-3">
            <div className="border-b border-gray-200 dark:border-gray-700/80 pb-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Troca de Status
              </h4>
            </div>
            {renderCategoryGrid(statusDocuments)}
          </div>
        )}

        {creationDocuments.length > 0 && (
          <div className="space-y-3">
            <div className="border-b border-gray-200 dark:border-gray-700/80 pb-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Cadastro Inicial
              </h4>
            </div>
            {renderCategoryGrid(creationDocuments)}
          </div>
        )}
      </div>
    </div>
  );
};

export default AttachedDocumentsGrid;
