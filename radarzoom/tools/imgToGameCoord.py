# python imgToGameCoord.py --to-game
# python imgToGameCoord.py --to-px

import argparse

# Calibrated world boundaries
worldXMin = -2231.1
worldXMax = 1568.9
worldYMin = -2032.9
worldYMax = 1693.1

# Image dimensions in pixels
sirka = 2729
vyska = 2729

# Command line argument setup
parser = argparse.ArgumentParser(description="Coordinate conversion between map (px) and game (X, Y).")
skupina = parser.add_mutually_exclusive_group(required=True)
skupina.add_argument("--to-game", action="store_true", help="Converts pixels (px, py) to game coordinates (X, Y)")
skupina.add_argument("--to-px", action="store_true", help="Converts game coordinates (X, Y) to pixels (px, py)")

args = parser.parse_args()

if args.to_game:
    px = float(input("Enter px: "))
    py = float(input("Enter py: "))

    u = px / sirka
    v = py / vyska

    x = worldXMin + u * (worldXMax - worldXMin)
    y = worldYMax - v * (worldYMax - worldYMin)

    print(f"\nResulting game coordinates:")
    print(f"X = {x:.2f}")
    print(f"Y = {y:.2f}")
    print(f"[{x:.2f}, {y:.2f}, 11.1]")

elif args.to_px:
    x = float(input("Enter game X: "))
    y = float(input("Enter game Y: "))

    u = (x - worldXMin) / (worldXMax - worldXMin)
    v = (worldYMax - y) / (worldYMax - worldYMin)

    px = u * sirka
    py = v * vyska

    print(f"\nResulting image coordinates:")
    print(f"px = {px:.2f} (rounded: {round(px)})")
    print(f"py = {py:.2f} (rounded: {round(py)})")