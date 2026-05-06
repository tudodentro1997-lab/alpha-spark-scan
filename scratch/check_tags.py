
import re

with open('src/components/CoinDetailView.tsx', 'r', encoding='utf-8') as f:
    lines = f.readlines()

stack = []
for i in range(368, 686):
    line = lines[i]
    clean_line = re.sub(r'//.*', '', line)
    
    for match in re.finditer(r'<(div|Accordion|AccordionItem|AccordionTrigger|AccordionContent|Button|Fragment|Tooltip|TooltipTrigger|TooltipContent)\b|</(div|Accordion|AccordionItem|AccordionTrigger|AccordionContent|Button|Fragment|Tooltip|TooltipTrigger|TooltipContent)\s*>|<>\s*|</>\s*', clean_line):
        tag = match.group(0)
        
        if tag.startswith('</'):
            if stack:
                popped_tag, popped_line = stack.pop()
                if popped_tag.startswith('<') and not tag.endswith(popped_tag[1:]):
                     if not (popped_tag == '<>' and tag == '</>'):
                        print(f"Mismatch at {i+1}: Closing {tag} but stack top is {popped_tag} from {popped_line}")
            else:
                print(f"Extra close at {i+1}: {tag}")
        elif tag.startswith('<'):
            content_after = clean_line[match.start():]
            closing_idx = content_after.find('>')
            if closing_idx != -1 and content_after[closing_idx-1] == '/':
                continue
            stack.append((tag, i+1))
