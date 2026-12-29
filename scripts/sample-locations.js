"use strict";

/**
 * SAMPLE DATA - NOT REAL HOSPITALS. For local preview only.
 * The official list must come from GET /api/locations, in this same shape.
 */
window.NasserED = window.NasserED || {};
window.NasserED.sampleLocations = (function () {
  const departments = (hospitalId) => [
    { id: `${hospitalId}-ed`, name: "Emergency (sample)" },
    { id: `${hospitalId}-icu`, name: "Intensive care (sample)" },
    { id: `${hospitalId}-surgery`, name: "Surgery (sample)" },
  ];
  const hospital = (id, name) => ({ id, name, departments: departments(id) });

  return {
    governorates: [
      { id: "gov-a", name: "Sample Governorate A", hospitals: [hospital("hosp-a1", "Sample Hospital A1"), hospital("hosp-a2", "Sample Hospital A2")] },
      { id: "gov-b", name: "Sample Governorate B", hospitals: [hospital("hosp-b1", "Sample Hospital B1")] },
      { id: "gov-c", name: "Sample Governorate C (no hospitals)", hospitals: [] },
    ],
  };
})();
