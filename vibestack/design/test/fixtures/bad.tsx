const outside = { border: "1px solid #fff", title: "Order #1042" }
export const Bad = () => (
  <div className="bg-red-500" style={outside}>
    <p className="text-[#fff]">a</p>
    <p style={{ color: "#fff" }}>b</p>
    {/* eslint-disable-next-line design-system/no-literal-colors */}
    <p style={{ color: "#000" }}>c</p>
    <p className="bg-white">d</p>
    <p className="text-black">e</p>
    <p className="bg-red-500!">f</p>
    <p className="!bg-red-500">g</p>
    <p className="bg-[red]">h</p>
    <p className="text-[color:rebeccapurple]">i</p>
    <p className="shadow-xl">j</p>
    <p className="shadow-2xl">k</p>
    <p className="rounded-2xl">l</p>
    <p className="font-serif">m</p>
    <p style={{ color: "red" }}>n</p>
    <p style={{ background: "color-mix(in oklch, var(--primary), var(--card))" }}>o</p>
    <p className="[box-shadow:0_0_0_4px_var(--primary)]">d</p>
    <p className="drop-shadow-[0_8px_18px_var(--primary)]">e</p>
    <p className="bg-[linear-gradient(red,blue)]">f</p>
    <p className="bg-[radial-gradient(circle,red_0%,blue_100%)]">g</p>
    <p className="[color:red]">h</p>
    <p className="[background:linear-gradient(red,blue)]">i</p>
    <p className="hover:[border-color:rebeccapurple]">j</p>
    <p className="bg-[RED]">k</p>
  </div>
)
const gradient = "linear-gradient(red, blue)"
