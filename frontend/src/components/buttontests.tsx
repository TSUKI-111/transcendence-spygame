{/* <button class="group relative inline-flex h-12 items-center justify-center overflow-hidden rounded-md bg-neutral-950 px-6 font-medium text-neutral-200 duration-500">
  <div class="translate-x-0 transition group-hover:-translate-x-[150%]">
    Hover me
  </div>
  <div class="absolute translate-x-[150%] transition group-hover:translate-x-0">
    Hover me
  </div>
</button>;
//// up is the skippy top one

<button class="group relative inline-flex h-12 items-center justify-center overflow-hidden rounded-md bg-neutral-950 px-6 font-medium text-neutral-200">
  <span>Hover me</span>
  <div class="absolute inset-0 flex h-full w-full justify-center [transform:skew(-12deg)_translateX(-100%)] group-hover:duration-1000 group-hover:[transform:skew(-12deg)_translateX(100%)]">
    <div class="relative h-full w-8 bg-white/20"></div>
  </div>
</button>;

<button className="group relative">
  <div className="relative z-10 inline-flex h-12 items-center justify-center overflow-hidden rounded-md border border-neutral-200 bg-transparent px-6 font-medium text-neutral-600 transition-all duration-300 group-hover:-translate-x-3 group-hover:-translate-y-3 group-active:translate-x-0 group-active:translate-y-0">
    Join room
  </div>
  <div className="absolute inset-0 z-0 h-full w-full rounded-md transition-all duration-300 group-hover:-translate-x-3 group-hover:-translate-y-3 group-hover:[box-shadow:5px_5px_#a3a3a3,10px_10px_#d4d4d4,15px_15px_#e5e5e5] group-active:translate-x-0 group-active:translate-y-0 group-active:shadow-none"></div>
</button>;

<button
  onClick={() => joinRoom(room.id)}
  type="button"
  className="group relative inline-flex h-12 items-center justify-center overflow-hidden rounded-md border border-neutral-200 font-medium"
>
  <div className="inline-flex h-12 translate-y-0 items-center justify-center bg-violet-500 px-6 text-neutral-950 transition group-hover:-translate-y-[150%]">
    Join Room
  </div>
  <div className="absolute inline-flex h-12 w-full translate-y-[100%] items-center justify-center bg-lime-500 px-6 text-neutral-50 transition duration-300 group-hover:translate-y-0">
    Join Room
  </div>
</button>;

<button
            onClick={() => navigate("/play")}
            type="button"
            className="group relative w-30 mt-2 h-10 overflow-hidden overflow-x-hidden rounded-full bg-purple-500 px-8 py-2 text-neutral-50"
          >
            <span className="relative z-10">Create Room</span>
            <span className="absolute inset-0 overflow-hidden rounded-md">
              <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full rounded-full bg-lime-300 transition-all duration-500 group-hover:-translate-x-0 group-hover:scale-150"></span>
            </span>
          </button> */}
