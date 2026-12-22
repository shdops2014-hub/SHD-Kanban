import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { formatDate } from '../../utils/formatters'
import { STAGE_COLORS } from '../../utils/constants'
import Badge from '../ui/Badge'
import useStore from '../../store/useStore'

export default function KanbanCard({ project, onClick }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: project.projectId })
  const prefetchProject = useStore((s) => s.prefetchProject)
  const markReviewed = useStore((s) => s.markReviewed)

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  const colors = STAGE_COLORS[project.stage] || STAGE_COLORS['Lead / Inquiry']
  const subtaskCount = project.subtaskCount || 0
  const imageCount = project.imageCount || 0

  const depositOverdue =
    project.stage === 'Deposit Received' &&
    project.lastUpdated &&
    (Date.now() - new Date(project.lastUpdated).getTime()) / 86400000 >= 10

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        if (project.needsReview) markReviewed(project.projectId)
        onClick(e)
      }}
      onMouseEnter={() => prefetchProject(project.projectId)}
      className={`relative bg-white rounded-xl border p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer select-none ${
        project.needsReview ? 'border-red-500 ring-1 ring-red-500' : 'border-gray-200'
      }`}
    >
      {project.needsReview && (
        <span
          title="New project: open to check the details"
          aria-label="New project"
          className="absolute top-2 right-2 flex items-center justify-center w-5 h-5 rounded-full bg-red-500 text-white text-xs font-bold"
        >
          !
        </span>
      )}
      {/* Project title */}
      <p className="font-semibold text-shd-dark text-sm leading-snug mb-1 truncate pr-6">
        {project.projectTitle || 'Untitled Project'}
      </p>

      {/* Customer name */}
      <p className="text-gray-500 text-xs mb-3 truncate">{project.customerName || '—'}</p>

      {/* Stage badge */}
      <Badge className={`${colors.badge} mb-3`}>{project.stage}</Badge>

      {/* Overdue deposit warning */}
      {depositOverdue && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mb-3">
          <span>⚠️</span>
          <span>Update Required</span>
        </div>
      )}

      {/* Footer row */}
      <div className="flex items-center justify-between text-xs text-gray-400 mt-2 pt-2 border-t border-gray-100">
        <span className="truncate mr-2">{project.dateReceived ? formatDate(project.dateReceived) : 'No date'}</span>
        {(subtaskCount > 0 || imageCount > 0) && (
          <div className="flex items-center gap-2 flex-shrink-0">
            {subtaskCount > 0 && (
              <span title={`${subtaskCount} subtask${subtaskCount !== 1 ? 's' : ''}`} className="flex items-center gap-0.5">
                <span>✓</span><span>{subtaskCount}</span>
              </span>
            )}
            {imageCount > 0 && (
              <span title={`${imageCount} image${imageCount !== 1 ? 's' : ''}`} className="flex items-center gap-0.5">
                <span>🖼</span><span>{imageCount}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
