import React from "react";
const range = (n) => Array.from({ length: n }, (_, i) => i);
function Bank({ flip }) {
  return (
    <g transform={flip ? "translate(1440 0) scale(-1 1)" : ""}>
      <path fill="#58bcb5" d="M0 429Q121 383 258 476T525 541L0 546Z" />
      <g fill="#359d94">
        {range(30).map((i) => {
          let x = i * 13,
            y = 430 + Math.min(85, Math.pow(i, 1.42) * 0.8) + 10 * Math.sin(i);
          return (
            <path
              key={i}
              transform={
                "translate(" +
                x +
                " " +
                y +
                ") scale(" +
                (1 + 0.4 * Math.cos(i * 34)) +
                ")"
              }
              d="M-15 26L-7 4L-11 5L0 -31L12 6L8 5L16 26Z"
            />
          );
        })}
      </g>
      <path fill="#54bf88" d="M0 410Q89 398 219 485T450 548H0" />
      <path fill="#8ed970" d="M0 449Q153 443 278 527Q373 525 419 550H0" />
      <path
        fill="#288e80"
        d="M0 502Q13 464 66 481Q107 426 157 502Q192 469 222 518Q266 496 287 538Q340 522 393 553H0"
      />
      <path fill="#b1ec76" d="M0 532Q94 511 208 543Q288 532 395 553H0" />
      <path fill="#348f89" opacity=".35" d="M0 553H410L231 567L263 577L0 610" />
      <g transform={flip ? "translate(0 24)" : ""}>
        <path
          fill="#247e71"
          d="M0 626Q29 592 79 653Q114 622 147 690Q235 664 271 750L0 900"
        />
        <path
          fill="#48b878"
          d="M0 659Q46 630 61 691Q139 646 173 735Q249 686 319 786L0 900"
        />
        <path fill="#90db63" d="M0 692Q128 694 255 754Q398 799 637 870H0" />
        <path fill="#67c665" d="M0 744Q105 729 257 794T618 873H0" />
        {range(33).map((i) => (
          <path
            key={i}
            fill={i % 2 ? "#329f69" : "#c9ed71"}
            transform={
              "translate(" +
              i * 13 +
              " " +
              (710 + i * 4 + 60 * Math.sin(i * 27) ** 2) +
              ")"
            }
            d="M0 0q-3 -20 -13 -21q0 13 13 21q11 -4 9 -16q-7 2 -9 16"
          />
        ))}
        {[
          [42, 740, 1],
          [138, 761, 0.8],
          [172, 752, 0.5],
          [244, 811, 1],
          [329, 817, 0.6],
          [72, 814, 0.7],
        ].map(([x, y, s]) => (
          <g
            key={x}
            transform={"translate(" + x + " " + y + ") scale(" + s + ")"}
          >
            {range(5).map((i) => (
              <ellipse
                key={i}
                rx="6"
                ry="9"
                cy="-8"
                fill="white"
                transform={"rotate(" + i * 72 + ")"}
              />
            ))}
            <circle r="6" fill="#ffba35" />
          </g>
        ))}
      </g>
    </g>
  );
}
export default function Scene() {
  return (
    <svg
      className="scene"
      viewBox="0 0 1440 850"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#81d5ff" />
          <stop offset="1" stopColor="#eafff6" />
        </linearGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#8eefe9" />
          <stop offset="1" stopColor="#37b8f3" />
        </linearGradient>
        <path
          id="cloud"
          d="M0 0Q0-24 35-23C44-70 91-77 115-55C145-153 270-105 261-42Q316-58 326-15Q371-20 380 0Z"
        />
      </defs>
      <path fill="url(#sky)" d="M0 0H1440V540H0Z" />
      <g className="sun">
        <circle cx="1145" cy="221" r="82" fill="#fff7bd" opacity=".25" />
        <circle cx="1145" cy="221" r="62" fill="#fff5b4" />
      </g>
      <g fill="white" opacity=".84">
        {[
          [-85, 263, 1.1],
          [342, 164, 0.36],
          [1074, 291, 1.25],
          [899, 343, 0.4],
          [-54, 362, 0.65],
        ].map(([x, y, s]) => (
          <use
            key={x}
            href="#cloud"
            transform={"translate(" + x + " " + y + ") scale(" + s + ")"}
          />
        ))}
      </g>
      <g fill="none" stroke="#428cae" strokeWidth="4" strokeLinecap="round">
        {[
          [354, 281, 1],
          [405, 260, 0.66],
          [1032, 177, 0.8],
        ].map(([x, y, s]) => (
          <path
            key={x}
            transform={"translate(" + x + " " + y + ") scale(" + s + ")"}
            d="M0 0q10-2 17 9q4-12 16-14"
          />
        ))}
      </g>
      <path
        fill="#a4e1e6"
        d="M0 350Q115 360 233 430Q298 334 422 429T775 468Q989 326 1073 394Q1150 465 1272 375T1440 334V550H0"
      />
      <path
        fill="#7dd1d2"
        d="M0 395Q188 361 296 458Q421 393 554 501L855 524Q1043 401 1145 449Q1282 369 1440 420V545H0"
      />
      <path fill="url(#lake)" d="M0 533H1440V850H0Z" />
      <Bank />
      <Bank flip />
      {range(64).map((i) => (
        <rect
          key={i}
          x={(i * 239) % 1440}
          y={560 + ((i * 53) % 270)}
          rx="4"
          width={12 + ((i * 17) % 86)}
          height={3 + (i % 4)}
          fill="white"
          opacity={i % 3 === 0 ? 0.7 : 0.29}
        />
      ))}
    </svg>
  );
}
