import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import ApplicationCard from './ApplicationCard';

export default function SortableCard({ application, dragDisabled, onEdit, onDelete, onView }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
        useSortable({ id: application._id, disabled: dragDisabled });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
    };

    return (
        <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
            <ApplicationCard application={application} onEdit={onEdit} onDelete={onDelete} onView={onView} />
        </div>
    );
}
