import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import ApplicationCard from './ApplicationCard';

export default function SortableCard({ application, dragDisabled, onView }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
        useSortable({ id: application._id, disabled: dragDisabled });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
    };

    return (
        <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
            <ApplicationCard application={application} onView={onView} />
        </div>
    );
}
