import { useMemo, useRef, useState } from "react";
import useLocale from "../../hooks/useLocale";
import { WORK_TYPE_OPTIONS } from "../../constant/WORK_TYPES";
import { useMissionWorkTypes } from "../../api/mission";

const CUSTOM_OPTION_VALUE = "__custom__";

/**
 * Shared Work Type selector for Create & Edit Mission forms.
 * Supports built-in work types, previously created custom types, and manual custom entry.
 */
export default function WorkTypeSelector({
  label,
  placeholder,
  value = "",
  onChange,
  error,
}) {
  const { t } = useLocale("mission");
  const { data: savedCustomTypes = [] } = useMissionWorkTypes();
  const [isCustomMode, setIsCustomMode] = useState(false);
  const customInputRef = useRef(null);

  const normalizedValue = typeof value === "string" ? value : "";

  const builtInSet = useMemo(
    () => new Set(WORK_TYPE_OPTIONS.map((opt) => opt.value)),
    []
  );

  const customOptions = useMemo(() => {
    const seen = new Set(builtInSet);
    const list = [];

    for (const raw of savedCustomTypes) {
      const cleaned = String(raw || "").trim();
      const key = cleaned.toLowerCase();
      if (cleaned && !seen.has(cleaned) && !seen.has(key)) {
        seen.add(cleaned);
        seen.add(key);
        list.push(cleaned);
      }
    }

    // Preserve a mission's existing custom work type on Edit before/if not in fetched list
    const currentTrimmed = normalizedValue.trim();
    if (
      !isCustomMode &&
      currentTrimmed &&
      !seen.has(currentTrimmed) &&
      !seen.has(currentTrimmed.toLowerCase())
    ) {
      list.unshift(currentTrimmed);
    }

    return list;
  }, [builtInSet, savedCustomTypes, normalizedValue, isCustomMode]);

  const handleSelectChange = (e) => {
    const selected = e.target.value;
    if (selected === CUSTOM_OPTION_VALUE) {
      setIsCustomMode(true);
      onChange?.("");
      setTimeout(() => customInputRef.current?.focus(), 0);
      return;
    }
    setIsCustomMode(false);
    onChange?.(selected);
  };

  const selectValue = isCustomMode ? CUSTOM_OPTION_VALUE : normalizedValue;

  return (
    <div>
      <label className="block text-gray-700 text-sm font-medium mb-1">
        {label || t("form.workType")}
      </label>

      <select
        value={selectValue}
        onChange={handleSelectChange}
        className={`w-full p-2 border ${
          error && !isCustomMode ? "border-red-500" : "border-gray-300"
        } rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white`}
      >
        <option value="">{placeholder || t("form.selectWorkTypeCreate")}</option>
        {WORK_TYPE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {t(opt.labelKey)}
          </option>
        ))}
        {customOptions.map((custom) => (
          <option key={custom} value={custom}>
            {custom}
          </option>
        ))}
        <option value={CUSTOM_OPTION_VALUE}>
          {t("form.customWorkTypeOption")}
        </option>
      </select>

      {isCustomMode && (
        <div className="mt-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-gray-600">
              {t("form.customWorkTypeLabel")}
            </span>
            <button
              type="button"
              onClick={() => {
                setIsCustomMode(false);
                onChange?.("");
              }}
              className="text-xs text-blue-500 hover:underline cursor-pointer"
            >
              {t("form.chooseFromList")}
            </button>
          </div>
          <input
            ref={customInputRef}
            type="text"
            maxLength={150}
            value={normalizedValue}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={t("form.customWorkTypePlaceholder")}
            className={`w-full border px-3 py-2 bg-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 ${
              error ? "border-red-500" : "border-gray-300"
            }`}
          />
        </div>
      )}

      {error && <p className="text-sm mt-1 text-red-500">{error}</p>}
    </div>
  );
}
