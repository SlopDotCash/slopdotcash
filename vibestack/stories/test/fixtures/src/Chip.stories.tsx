import { Chip } from "./Chip.tsx";

export default { title: "Kit/Chip", component: Chip };
const Default = { args: { text: "By hand" } };
const Custom = { args: { text: "Custom", on: true } };
export { Custom, Default };
