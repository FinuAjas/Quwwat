"""Haze, glow and colour for one Good Hope mockup, with the shared finisher: python finish.py <shot> [exposure]"""
import os
import runpy
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..'), os.path.join(HERE, '..', 'lib')]
import shots_gh

sys.modules['shots'] = shots_gh
runpy.run_path(os.path.join(HERE, '..', 'finish.py'), run_name='__main__')
