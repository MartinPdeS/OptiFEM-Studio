import { build } from "esbuild";
const built = await build({
  stdin: {
    contents: `
      export { ResultStream } from "./src/delivery";
      export {compareMeasurements} from "./src/validation";
      export {importStudyYaml, exportStudyYaml, readPlan} from "./src/studyPlan";
      export * from "./src/evaluation";
      export * from "./src/diagnostics";
      export {selectionDraft} from "./src/geometry";
      export {designFront} from "./src/studyAlgorithms";
      export {frameVolume} from "./src/framing";
      export * from "./src/results/electromagnetics";
      export * from "./src/waveLayers";
      export * from "./src/engineering";
      export * from "./src/polygonSnap";
      export * from "./src/results/playback";
      export * from "./src/motion";
      export * from "./src/physicsPlots";
      export * from "./src/fieldRegistry";
      export { physicsPlan } from "./src/physicsPlan";
      export * from "./src/workspaceLibrary";
      export { physicsLinks } from "./src/physicsLinks";
      export { engineeringIssue, selectEngineeringModel, engineeringChoices } from "./src/engineeringModel";
      export * from "./src/plotDistribution";
      export {defaultPlot} from "./src/exampleData";
      export * from "./src/bodyViews";
      export {velocityFields,coreSegments,layerField} from "./src/resultLayers";
      export * from "./src/geometry";
      export {spectrum,distribution,polarization} from "./src/statistics";
      export { tutorials } from "./src/tutorials";
      export { flagships } from "./src/flagships";
      export {catalog as references, sample, opticalRange, unavailable, applyReference, assignVolume} from "./src/materials/library";
      export * from "./src/threshold";
      export * from "./src/spectra";
      export * from "./src/designStudy";
      export * from "./src/studyScale";
      export * from "./src/studySelection";
      export {samples as studySamples,propose,customList,linkInputs,passes} from "./src/studyAlgorithms";
      export * from "./src/layoutImport";
      export * from "./src/network";
      export * from "./src/designSolid";
      export * from "./src/planarIndex";
      export * from "./src/checks";
      export * from "./src/quality";
      export * from "./src/meshPreview";
      export * from "./src/recovery";
      export {openArchive} from "./src/archive";
      export * from "./src/solver";
      export * from "./src/measureStudy";
      export * from "./src/inspection";
      export * from "./src/stepBoxes";
      export {projectStepField} from "./src/stepField";
      export {resolvePorts} from "./src/stepStudy";
      export {isosurface,volumeFigure} from "./src/volumeView";
      export * from "./src/fieldScale";
      export * from "./src/quantities";
      export * from "./src/derived";
      export * from "./src/project3";
      export * from "./src/parameters";
      export * from "./src/model";
      export * from "./src/catalog";
      export * from "./src/examplePreviews";
      export * from "./src/solid";
      export * from "./src/surfaces";
      export {boxSection, extremePoint, displayField,section, meshFaces, meshEdges} from "./src/tetra";
      export { StudyReuse } from "./src/studyReuse";
      export { projectView, requestedViews, resolveStudyView, viewBytes } from "./src/studyStorage";
      export { readingLabel, splitStudyPlan } from "./src/studyPresentation";
    `,
    resolveDir: process.cwd(),
  },
  // Only the JavaScript API runs in Node. Browser builds still bundle styles.
  loader: { ".css": "empty" },
  bundle: true,
  format: "esm",
  write: false,
});
export const {
  captureSetup, applySetup, modelFields, resultFields, checkPorts, physicsPlan, physicsLinks, engineeringIssue, selectEngineeringModel, engineeringChoices,
  plotHistogram, percentileRange, propagationLimit, metallicScattering, recommendedPlot, physicsPlot, analysisPlots, physicsKey, defaultPlot,
  assessment, refineStudy, correlation, insideBrush, gridEffects, interpolateGrid, robustCandidate,
  StudyReuse, projectView, requestedViews, resolveStudyView, viewBytes, readingLabel, splitStudyPlan,
  compareMeasurements, ResultStream, resolveGeometry, describeFailure, guidanceText, SolverError, importStudyYaml, exportStudyYaml, readPlan, compareModes, auditRun, integrateField, lineReadings, selectionDraft, designFront,
  frameVolume, studyLabels, studyScale, gridAxis, studySamples, propose, customList, linkInputs, passes,
  apertureArea, phaseZero, waveComponents, signedSurfaces, validWaveSettings, temReference, redistributedPower, scatteredElectric,
  energyDensity, energyMaterials, projectField, samples, modeSummary, powerFlow,
  resonance, stages, wakeReading, assessSolution, spectrum, distribution, polarization, tutorials, flagships, SweepQueue, references, sample, opticalRange, unavailable, applyReference, assignVolume,
  sampledOptimum, designCases, scoreDesign, constrainProfile, validProfile, extendEnd, nextDesign, finishVertex, cornerProfile, volumeAbove, parseSpectrum, opticalSample, rankDesigns, dispersionRows, tolerancePairs, importLayout, exportLayout, readNetwork, writeNetwork, polygonBounds,
  designSolid, body: designBody,
  studyReading, appendReading, studyDefaults, cellAt, traceFlow, flowTexture, checks, solveTiming, budgetGuide, previewRefinement, openArchive, readDrawings, writeDrawings, recoverVolume, saveDraft, runJob,
  projectStepField, resolvePorts, sameStepSolids, stepMaterials, importBoxes, checkBoxMesh, sphereVolumes,pattern,probeTriangle,regionStats,alignment,isosurface,volumeFigure,displayQuantity, formatQuantity, parseQuantity, phaseSamples, companionVector, fieldRange, peakMagnitude, recoverCorners, fraction, crossing, levels, automaticPalette, palettes,
  coreSegments, bodySurfaces, opacityField, layerField, velocityFields, polygonTarget, blank, item, frameAtTime, sampleSeries, sectionFrame, MotionClock, clipSeconds, rotorState, drivenShaft, referenceSamples,
  extremePoint,
  pathSample,
  onPath,
  triangleArea,
  derive,
  parameterInputs, expressions, geometry, bindDimension, constrain, dimensionInput, EditHistory, stretchFace,
  prepare, geometryColors,
  scatteringCheck,
  wavelengthGrid,
  assign,
  validate,
  displayField,
  rescaleGrid,
  meshSeries,
  convergenceRows,
  meshCandidates,
  meshLimit,
  difference,
  exterior,
  indexAt,
  resolve,
  project,
  adaptiveQuantity,
  parse,
  catalog,
  captions,
  previews,
  examples,
  preset,
  activePhysics,
  selectPhysics,
  parseVolume,
  extrude,
  interpolate,
  formatIntegral, boxSection, sliceIntegral, section: cutSection,
  meshFaces,
  meshEdges,
  curvedSurface,
  roundLayers,
} = await import("data:text/javascript;base64," + Buffer.from(built.outputFiles[0].contents).toString("base64"));
