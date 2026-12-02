import React from "react";

const EmptyState = ({
  icon: Icon,
  title,
  description,
  hasFilter = false,
  onClearFilter,
  clearLabel = "Clear Search",
}) => {
  return (
    <div className="py-16 text-center text-gray-500">
      {Icon && <Icon className="mx-auto text-4xl text-gray-300 mb-3" />}
      <h3 className="text-base font-semibold text-gray-700">{title}</h3>
      {description && (
        <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
          {description}
        </p>
      )}
      {hasFilter && onClearFilter && (
        <button
          type="button"
          onClick={onClearFilter}
          className="mt-4 px-3 py-1.5 bg-admin_primary text-white text-xs font-medium rounded hover:opacity-90"
        >
          {clearLabel}
        </button>
      )}
    </div>
  );
};

export default EmptyState;
