"""Where things live. Set MOCKUP_WORK to keep the downloads, built libraries and renders somewhere else."""
import os
REPO=os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
S=os.environ.get('MOCKUP_WORK') or os.path.join(REPO,'.cache','mockups')
MODELS=os.path.join(REPO,'public','models','')
os.makedirs(S,exist_ok=True)
