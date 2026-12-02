import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import SortableCard from './SortableCard';

export default function Column({ id, title, applications, dragDisabled, onView }) {
    // makes the column itself a drop target, so empty columns accept cards
    const { setNodeRef, isOver } = useDroppable({ id });

    return (
        <section className={`column ${isOver ? 'over' : ''}`} data-status={id}>
            <h3>
                <span className="column-title">{title}</span>
                <span className="count" aria-label={`${applications.length} applications`}>{applications.length}</span>
            </h3>
            <SortableContext
                items={applications.map((a) => a._id)}
                strategy={verticalListSortingStrategy}
            >
                <div ref={setNodeRef} className="column-body">
                    {applications.map((a) => (
                        <SortableCard
                            key={a._id}
                            application={a}
                            dragDisabled={dragDisabled}
                            onView={onView}
                        />
                    ))}
                    {applications.length === 0 && <p className="empty">{dragDisabled ? 'No matches in this stage' : 'No applications in this stage yet'}</p>}
                </div>
            </SortableContext>
        </section>
    );
}
