
import sys

filename = 'src/components/CoinDetailView.tsx'
with open(filename, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Delete lines 385 to 701 (1-indexed)
# In 0-indexed: index 384 to 700
new_lines = lines[:384] + lines[701:]

with open(filename, 'w', encoding='utf-8') as f:
    f.writelines(new_lines)

print(f"Deleted {701-384} lines.")
